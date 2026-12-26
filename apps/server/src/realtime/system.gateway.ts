import { Logger } from '@nestjs/common';
import {
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WsException,
  type WsResponse,
} from '@nestjs/websockets';
import {
  SYSTEM_PING,
  SYSTEM_PONG,
  type SystemPong,
  systemPingSchema,
} from '@mortal-odyssey/contracts';
import type { Socket } from 'socket.io';

/** Technical connectivity check. Contains no game or session behaviour. */
@WebSocketGateway()
export class SystemGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(SystemGateway.name);

  handleConnection(client: Socket): void {
    this.logger.debug(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage(SYSTEM_PING)
  handlePing(@MessageBody() payload: unknown): WsResponse<SystemPong> {
    const ping = systemPingSchema.safeParse(payload);
    if (!ping.success) throw new WsException(`Invalid ${SYSTEM_PING} payload`);
    return {
      event: SYSTEM_PONG,
      data: { id: ping.data.id, serverTime: new Date().toISOString() },
    };
  }
}
