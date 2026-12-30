import { Controller, Get, HttpException, HttpStatus, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthMember } from '../auth/auth.service.js';
import { AuthService } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { CurrentMember, SessionGuard, SessionNoTouch } from '../auth/session.guard.js';
import { type LiveEvent, LiveEvents } from './live-events.js';

interface StreamRequest {
  once(event: 'close', listener: () => void): void;
}
interface StreamResponse {
  status(code: number): StreamResponse;
  setHeader(name: string, value: string): void;
  flushHeaders(): void;
  write(chunk: string): boolean;
  end(): void;
}

/** A comment line every 25 s keeps proxies from closing a quiet line. */
const PING_MS = 25_000;
/** A line lives 30 minutes, then the browser opens a new one (and the login is checked again). */
const MAX_LINE_MS = 30 * 60_000;
/** Open lines per member (tabs, phone + computer); more = refused (abuse). */
export const MAX_LINES_PER_MEMBER = 10;

const PROBE_MS = 3000;

function startStream(res: StreamResponse): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  // nginx / Hostinger reverse proxy: send each event at once, do not collect them.
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

/**
 * Live line (Server-Sent Events, owner rule 17 Dec, CLAUDE.md section 20): the logged-in screen keeps this open; the
 * server writes an event name when something changed (see live-events.ts). Only for the member's own events; no data.
 * Opening it does not count as use of the login (an admin's lock after 30 minutes still comes).
 */
@ApiTags('live')
@Controller('live')
export class LiveController {
  constructor(
    private readonly live: LiveEvents,
    private readonly auth: AuthService,
  ) {}

  /**
   * Proof that events stream through every proxy in front (door of the server, website): "ready" at
   * once, "done" 3 s later. A proxy that collects the answer would deliver both together. No login, no data.
   */
  @Get('probe')
  @ApiOkResponse({ description: 'text/event-stream: "ready" at once, "done" after 3 s' })
  probe(@Req() req: StreamRequest, @Res() res: StreamResponse): void {
    startStream(res);
    res.write('event: ready\ndata: {}\n\n');
    const later = setTimeout(() => {
      res.write('event: done\ndata: {}\n\n');
      res.end();
    }, PROBE_MS);
    req.once('close', () => clearTimeout(later));
  }

  @Get()
  @UseGuards(SessionGuard)
  @SessionNoTouch()
  @ForALook()
  @ApiOkResponse({ description: 'text/event-stream: "event: ready" first, then "session" / "account"; ": ping" every 25 s' })
  open(@CurrentMember() member: AuthMember, @Req() req: StreamRequest, @Res() res: StreamResponse): void {
    // Who looks at a member's screens hears only what happens to his own login (Phase 9.6).
    const userId = member.look?.byId ?? member.userId;
    if (this.live.bus.count(userId) >= MAX_LINES_PER_MEMBER) {
      throw new HttpException({ code: 'TOO_MANY_LIVE_LINES' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    startStream(res);
    // Reconnect after 5 s if the line drops. "ready" proves to the screen that events really come through every proxy
    // (only then does it stop its 30-second check).
    res.write('retry: 5000\nevent: ready\ndata: {}\n\n');

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(ping);
      clearTimeout(lifetime);
      for (const stop of unsubscribe) stop();
      res.end();
    };
    const send = (event: LiveEvent) => {
      if (closed) return;
      res.write(`event: ${event}\ndata: {}\n\n`);
      // After a login change, this line ends if its own login ended (the screen then goes to the login page).
      if (event === 'session') {
        void this.auth.isSessionLive(member.sessionId).then((live) => !live && close(), () => close());
      }
    };
    const unsubscribe = [this.live.bus.subscribe(userId, send)];
    // A test session ("Switch panel") ends with the login of its Super Admin.
    const by = member.test ?? member.house;
    if (by) unsubscribe.push(this.live.bus.subscribe(by.adminId, (event) => event === 'session' && send(event)));
    const ping = setInterval(() => !closed && res.write(': ping\n\n'), PING_MS);
    const lifetime = setTimeout(close, MAX_LINE_MS);
    req.once('close', close);
  }
}
