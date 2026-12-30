import { getHexTile, type HexCoordinate } from '../board/index.js';
import type { Cause, EffectSubject, IntegrationRequest } from '../integration/index.js';
import { changeHealth, type GameSession, type SessionSuccess } from '../session/index.js';
import { endTurn, setEligibility, type CombatTurns, type TurnTransition } from '../turns/index.js';
import type { CombatEffectApplication } from './definitions.js';
import { combatBoard, createScene, type Combatant } from './scene.js';
import type { CombatContext, CombatEvent, CombatState, CombatSuccess } from './types.js';

/**
 * Internal. One operation while it is carried out: the only thing here that changes. It begins after
 * everything was validated, and never leaves the operation, so callers only see immutable states.
 */
export class CombatDraft {
  session: GameSession;
  state: CombatState;
  readonly events: CombatEvent[] = [];
  readonly #requests: IntegrationRequest[] = [];
  readonly #context: CombatContext;
  #useId = '';
  #effectCount = 0;

  constructor(session: GameSession, state: CombatState, context: CombatContext) {
    this.session = session;
    this.state = state;
    this.#context = context;
  }

  /** Begins a move or a use of an ability, and gives it its identifier. */
  beginUse(): string {
    const actionCount = this.state.actionCount + 1;
    this.state = { ...this.state, actionCount };
    this.#useId = `${this.state.combatId}:${actionCount}`;
    return this.#useId;
  }

  scene() {
    return createScene(this.session, this.state, this.#context);
  }

  keepSession({ session, events }: SessionSuccess): void {
    this.session = session;
    this.events.push(...events);
  }

  /** @throws Error when it was refused, because that had to be checked before. */
  keepTurns(result: TurnTransition<CombatTurns>): void {
    if (!result.ok) throw new Error(`Unexpected refusal of a turn: ${result.reason}`);
    this.state = { ...this.state, turns: result.state };
    this.events.push(...result.events);
  }

  /** Damages or heals. The health of characters belongs to the session, that of enemies is here. */
  changeHealth(target: Combatant, amount: number, reason: string): void {
    if (amount === 0) return;
    const { participantId, side, statistics } = target;
    if (side === 'characters') {
      this.keepSession(
        changeHealth(
          this.session,
          { characterId: participantId, amount, reason },
          this.#context.session,
        ),
      );
      return;
    }
    const enemies = this.state.enemies.map((enemy) => {
      if (enemy.participantId !== participantId) return enemy;
      const from = enemy.health;
      const { maximumHealth } = statistics;
      const to = Math.min(maximumHealth, Math.max(0, Math.min(from, maximumHealth) + amount));
      if (from === to) return enemy;
      this.events.push({ type: 'enemy-health-changed', participantId, from, to, reason });
      if (to === 0) this.events.push({ type: 'enemy-defeated', participantId });
      return { ...enemy, health: to };
    });
    this.state = { ...this.state, enemies };
  }

  /** Asks the effects system. Combat itself never applies an effect. */
  applyEffects(effects: readonly CombatEffectApplication[] = [], subject: EffectSubject): void {
    for (const { definitionId, duration } of effects) {
      this.#effectCount += 1;
      this.#requests.push({
        type: 'apply-effect',
        effectId: `${this.#useId}:${this.#effectCount}`,
        definitionId,
        subject,
        cause: this.#cause(),
        duration,
      });
    }
  }

  removeEffect(definitionId: string, subject: EffectSubject): void {
    this.#requests.push({
      type: 'remove-effects',
      select: { by: 'definition', definitionId, subject },
      cause: this.#cause(),
    });
  }

  /** Changes a position, and asks for the effects of every hexagon on the way. */
  moveAlong(
    { participantId, subject }: Combatant,
    path: readonly HexCoordinate[],
    forced: boolean,
  ): void {
    const position = path.at(-1);
    if (!position || path.length < 2) return;
    this.state = {
      ...this.state,
      positions: { ...this.state.positions, [participantId]: position },
    };
    this.events.push({
      type: 'combatant-moved',
      useId: this.#useId,
      participantId,
      path,
      forced,
    });
    const board = combatBoard(this.state);
    for (const step of path.slice(1)) {
      const terrainId = getHexTile(board, step)?.terrainId ?? '';
      const terrain = this.#context.catalog.terrains.get(terrainId);
      this.applyEffects(terrain?.effectsOnEntering, subject);
    }
  }

  /**
   * The end of every operation: decides whether the combat is over, and otherwise who can still take
   * turns. Publishes `combat-ended`, once, because a state with an outcome is never changed again.
   */
  settle(): CombatSuccess {
    if (!this.state.outcome) {
      const combatants = [...this.scene().combatants.values()];
      const isStanding = (side: Combatant['side']) =>
        combatants.some((each) => each.side === side && each.condition === 'able');
      const charactersStand = isStanding('characters');
      if (!isStanding('enemies')) {
        this.end(charactersStand ? 'victory' : this.#context.rules.mutualDefeat);
      } else if (!charactersStand) this.end('defeat');
      else this.#updateEligibility(combatants);
    }
    return this.result();
  }

  end(outcome: NonNullable<CombatState['outcome']>): void {
    this.state = { ...this.state, outcome };
    const { combatId, cause, turns, characterIds, enemies } = this.state;
    this.events.push({
      type: 'combat-ended',
      combatId,
      cause,
      outcome,
      rounds: turns.clock.elapsedRounds,
      characterIds,
      defeatedEnemyIds: enemies
        .filter(({ health }) => health === 0)
        .map(({ participantId }) => participantId),
    });
  }

  result(): CombatSuccess {
    const { session, state, events } = this;
    return { ok: true, session, state, events, requests: this.#requests };
  }

  #updateEligibility(combatants: readonly Combatant[]): void {
    this.keepTurns(
      setEligibility(
        this.state.turns,
        combatants.map(({ participantId, condition }) => ({
          participantId,
          eligible: condition === 'able',
        })),
      ),
    );
    const { phase, participants } = this.state.turns;
    if (phase.status !== 'turn-active') return;
    const { participantId } = phase;
    // Whoever falls in their own turn cannot end it themselves.
    if (participants.some((slot) => slot.participantId === participantId && !slot.eligible)) {
      this.keepTurns(endTurn(this.state.turns, participantId));
    }
  }

  #cause(): Cause {
    return { system: 'combat', id: this.#useId };
  }
}
