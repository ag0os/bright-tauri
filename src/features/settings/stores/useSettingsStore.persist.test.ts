/**
 * useSettingsStore persistence key.
 */

import { describe, expect, it } from 'vitest';
import { useSettingsStore } from './useSettingsStore';

describe('useSettingsStore persistence', () => {
  it('saves settings under the bright-tauri-settings key', () => {
    useSettingsStore.getState().setMaxSnapshotsPerVersion(20);

    expect(localStorage.setItem).toHaveBeenLastCalledWith(
      'bright-tauri-settings',
      expect.stringContaining('"maxSnapshotsPerVersion":20'),
    );
  });
});
