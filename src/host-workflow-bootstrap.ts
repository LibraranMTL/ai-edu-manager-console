type BootstrapResult = { ok?: boolean; code?: string };

// Retry only transient archive admission, never a business write or recovery block.
export async function readWorkflowBootstrap<T extends BootstrapResult>(
  invoke: (action: string) => Promise<T>,
  active: () => boolean,
  pause: (milliseconds: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
) {
  for (let attempt = 0; attempt < 5 && active(); attempt++) {
    const [license, students] = await Promise.all([invoke('license'), invoke('students')]);
    if (!active()) return null;
    if ([license, students].some(result => result.code === 'archive_busy') && attempt < 4) {
      await pause(250 * 2 ** attempt);
      continue;
    }
    return { license, students };
  }
  return null;
}
