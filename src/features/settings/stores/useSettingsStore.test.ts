import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from './useSettingsStore';

const DEFAULTS = {
  snapshotTrigger: 'character_count',
  snapshotCharacterThreshold: 500,
  maxSnapshotsPerVersion: 50,
};

describe('useSettingsStore', () => {
  beforeEach(() => {
    useSettingsStore.getState().resetToDefaults();
  });

  it('starts with the default snapshot settings', () => {
    expect(useSettingsStore.getInitialState()).toMatchObject(DEFAULTS);
    expect(useSettingsStore.getState()).toMatchObject(DEFAULTS);
  });

  it('sets the snapshot trigger', () => {
    useSettingsStore.getState().setSnapshotTrigger('on_leave');
    expect(useSettingsStore.getState().snapshotTrigger).toBe('on_leave');
  });

  it('sets the snapshot character threshold', () => {
    useSettingsStore.getState().setSnapshotCharacterThreshold(1200);
    expect(useSettingsStore.getState().snapshotCharacterThreshold).toBe(1200);
  });

  it('sets the maximum snapshots per version', () => {
    useSettingsStore.getState().setMaxSnapshotsPerVersion(7);
    expect(useSettingsStore.getState().maxSnapshotsPerVersion).toBe(7);
  });

  it('resets every setting to its default', () => {
    const state = useSettingsStore.getState();
    state.setSnapshotTrigger('on_leave');
    state.setSnapshotCharacterThreshold(1200);
    state.setMaxSnapshotsPerVersion(7);
    useSettingsStore.getState().resetToDefaults();
    expect(useSettingsStore.getState()).toMatchObject(DEFAULTS);
  });
});
