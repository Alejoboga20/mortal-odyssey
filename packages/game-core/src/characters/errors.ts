export type CharacterErrorCode =
  | 'invalid-definition'
  | 'invalid-data'
  | 'invalid-identifier'
  | 'invalid-name'
  | 'invalid-value'
  | 'unknown-profession'
  | 'unknown-skill'
  | 'unknown-technique'
  | 'unknown-character'
  | 'budget-exceeded'
  | 'limit-exceeded'
  | 'duplicate-modifier'
  | 'invalid-party'
  | 'invalid-ownership'
  | 'duplicate-milestone'
  | 'maximum-level';

/** Why an operation was rejected. Nothing was applied: every operation returns a new value or throws. */
export class CharacterError extends RangeError {
  override readonly name = 'CharacterError';
  readonly code: CharacterErrorCode;

  constructor(code: CharacterErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
