import { newId } from '@kairo/contracts';

export function getDeviceId(): string {
  let id = localStorage.getItem('kairo.deviceId');
  if (!id) { id = newId('web_'); localStorage.setItem('kairo.deviceId', id); }
  return id;
}
