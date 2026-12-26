/** Which browser the extension tests run in: KAIRO_BROWSER=edge (default) | brave | chrome. */
const BRAVE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
export function browserLaunch(): { channel?: string; executablePath?: string } {
  const b = process.env.KAIRO_BROWSER ?? 'edge';
  if (b === 'brave') return { executablePath: process.env.BRAVE_PATH ?? BRAVE };
  if (b === 'chrome') return { channel: 'chrome' };
  return { channel: 'msedge' };
}
