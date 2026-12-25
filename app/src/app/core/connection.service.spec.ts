import { TestBed } from '@angular/core/testing';
import { ConnectionStatus, ConnectionStatusChangeListener } from '@capacitor/network';
import { ConnectionService, NETWORK } from './connection.service';

describe('ConnectionService', () => {
  let changed: ConnectionStatusChangeListener;
  let answer: (status: ConnectionStatus) => void;
  let fail: (error: Error) => void;
  const online: ConnectionStatus = { connected: true, connectionType: 'wifi' };
  const offline: ConnectionStatus = { connected: false, connectionType: 'none' };
  const turn = () => new Promise((resolve) => setTimeout(resolve));

  function create() {
    const status = new Promise<ConnectionStatus>((resolve, reject) => ((answer = resolve), (fail = reject)));
    const addListener = async (_: string, listener: ConnectionStatusChangeListener) => {
      changed = listener;
      return { remove: async () => undefined };
    };
    TestBed.configureTestingModule({
      providers: [{ provide: NETWORK, useValue: { getStatus: () => status, addListener } }],
    });
    return TestBed.inject(ConnectionService);
  }

  it('starts from what the phone says, and counts as connected until it does', async () => {
    const connection = create();
    expect(connection.offline()).toBeFalse();
    answer(offline);
    await turn();
    expect(connection.offline()).toBeTrue();
  });

  it('follows the connection as it goes and comes back', () => {
    const connection = create();
    changed(offline);
    expect(connection.offline()).toBeTrue();
    changed(online);
    expect(connection.offline()).toBeFalse();
  });

  it('keeps a change that came before the first answer', async () => {
    const connection = create();
    changed(offline);
    answer(online);
    await turn();
    expect(connection.offline()).toBeTrue();
  });

  it('counts as connected when the phone cannot say', async () => {
    const connection = create();
    fail(new Error('unavailable'));
    await turn();
    expect(connection.offline()).toBeFalse();
  });
});
