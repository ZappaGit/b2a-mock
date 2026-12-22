import { describe, expect, it, vi } from 'vitest';
import { handleControl, type ControlTarget } from '../../../src/acp/control.js';
import type { AcpRequest } from '../../../src/acp/types.js';

const CONTROL_TOKEN = 'control-sintetico';

function fakeTarget(overrides: Partial<ControlTarget> = {}): ControlTarget {
  return {
    selectScenario: vi.fn(() => ({ ok: true as const })),
    reset: vi.fn(),
    advanceClock: vi.fn(),
    approve: vi.fn(() => ({ ok: true as const, value: { id: 'cs_1', status: 'ready_for_payment' } as never })),
    ...overrides,
  };
}

function post(path: string, body: unknown, overrides: Partial<AcpRequest['headers']> = {}): AcpRequest {
  return {
    method: 'POST',
    path,
    headers: {
      host: '127.0.0.1:8787',
      'content-type': 'application/json',
      authorization: `Bearer ${CONTROL_TOKEN}`,
      ...overrides,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

function controlError(response: { body: string }): { code: string } {
  return JSON.parse(response.body) as { code: string };
}

describe('endpoint de control: acceso', () => {
  it('rechaza un Host que no es loopback, para frenar el rebinding de DNS desde una web', () => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/reset', undefined, { host: 'evil.example:8787' }), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(403);
    expect(controlError(response).code).toBe('forbidden_host');
    expect(target.reset).not.toHaveBeenCalled();
  });

  it('rechaza una petición sin cabecera Host', () => {
    const request = post('/_b2a/reset', undefined);
    const withoutHost = { ...request, headers: { ...request.headers, host: undefined } as never };

    const response = handleControl(withoutHost, { token: CONTROL_TOKEN, target: fakeTarget(), log: () => {} });

    expect(response.status).toBe(403);
  });

  it('exige application/json en POST, para que un formulario de otra web no llegue a la ruta', () => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/reset', undefined, { 'content-type': 'text/plain' }), {
      token: CONTROL_TOKEN,
      target,
      log: () => {},
    });

    expect(response.status).toBe(415);
    expect(target.reset).not.toHaveBeenCalled();
  });

  it('responde 401 sin el token de control', () => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/reset', undefined, { authorization: undefined }), {
      token: CONTROL_TOKEN,
      target,
      log: () => {},
    });

    expect(response.status).toBe(401);
    expect(target.reset).not.toHaveBeenCalled();
  });

  it('no acepta el token de ACP: son dos secretos distintos (D29)', () => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/reset', undefined, { authorization: 'Bearer token-acp' }), {
      token: CONTROL_TOKEN,
      target,
      log: () => {},
    });

    expect(response.status).toBe(401);
  });

  it('responde 404 a una ruta de control desconocida y 405 a un GET', () => {
    const options = { token: CONTROL_TOKEN, target: fakeTarget(), log: () => {} };

    expect(handleControl(post('/_b2a/nada', {}), options).status).toBe(404);
    expect(handleControl({ ...post('/_b2a/reset', undefined), method: 'GET' }, options).status).toBe(405);
  });
});

describe('endpoint de control: acciones', () => {
  it('reinicia la ejecución con POST /_b2a/reset', () => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/reset', undefined), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(200);
    expect(target.reset).toHaveBeenCalledOnce();
  });

  it('cambia de escenario con POST /_b2a/scenario y acepta null para quitarlo', () => {
    const target = fakeTarget();
    const options = { token: CONTROL_TOKEN, target, log: () => {} };

    expect(handleControl(post('/_b2a/scenario', { scenario: 'stock-se-agota' }), options).status).toBe(200);
    expect(handleControl(post('/_b2a/scenario', { scenario: null }), options).status).toBe(200);
    expect(target.selectScenario).toHaveBeenNthCalledWith(1, 'stock-se-agota');
    expect(target.selectScenario).toHaveBeenNthCalledWith(2, null);
  });

  it('devuelve 400 con los motivos si el escenario no compila', () => {
    const target = fakeTarget({ selectScenario: vi.fn(() => ({ ok: false as const, issues: ['no existe el escenario «x»'] })) });

    const response = handleControl(post('/_b2a/scenario', { scenario: 'x' }), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toMatchObject({ code: 'scenario_rejected', issues: ['no existe el escenario «x»'] });
  });

  it.each([{ scenario: 3 }, { scenario: '' }, {}, 'texto'])('rechaza el cuerpo de escenario %j', (body) => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/scenario', body), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(400);
    expect(target.selectScenario).not.toHaveBeenCalled();
  });

  it('avanza el reloj en segundos con POST /_b2a/clock/advance, convertidos a milisegundos', () => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/clock/advance', { seconds: 1801 }), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(200);
    expect(target.advanceClock).toHaveBeenCalledWith(1_801_000);
  });

  it.each([{ seconds: -1 }, { seconds: 1.5 }, { seconds: '60' }, {}])('rechaza el avance %j', (body) => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/clock/advance', body), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(400);
    expect(target.advanceClock).not.toHaveBeenCalled();
  });

  it('concede la aprobación con POST /_b2a/sessions/{id}/approve y devuelve el id y el estado', () => {
    const target = fakeTarget();

    const response = handleControl(post('/_b2a/sessions/cs_7/approve', undefined), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(200);
    expect(target.approve).toHaveBeenCalledWith('cs_7');
    expect(JSON.parse(response.body)).toEqual({ id: 'cs_1', status: 'ready_for_payment' });
  });

  it.each([
    ['not_found', 404, 'not_found'],
    ['expired', 400, 'expired'],
    ['already_completed', 409, 'conflict'],
    ['not_pending', 409, 'not_pending'],
  ] as const)('traduce el motivo %s a %i con código %s', (reason, status, code) => {
    const target = fakeTarget({ approve: vi.fn(() => ({ ok: false as const, reason, sessionId: 'cs_7' })) });

    const response = handleControl(post('/_b2a/sessions/cs_7/approve', undefined), { token: CONTROL_TOKEN, target, log: () => {} });

    expect(response.status).toBe(status);
    expect(controlError(response).code).toBe(code);
  });
});

describe('endpoint de control: registro', () => {
  it('escribe cada llamada en el registro, también las rechazadas, con método y ruta', () => {
    const log = vi.fn();

    handleControl(post('/_b2a/reset', undefined, { authorization: 'Bearer mal' }), { token: CONTROL_TOKEN, target: fakeTarget(), log });
    handleControl(post('/_b2a/reset', undefined), { token: CONTROL_TOKEN, target: fakeTarget(), log });

    expect(log).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenNthCalledWith(1, expect.stringContaining('POST /_b2a/reset'));
    expect(log).toHaveBeenNthCalledWith(2, expect.stringContaining('POST /_b2a/reset'));
  });
});
