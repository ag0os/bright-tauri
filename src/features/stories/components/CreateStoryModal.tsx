/**
 * Create Story Modal
 *
 * Modal component for creating a new story with form validation and error handling.
 */

import { X } from '@phosphor-icons/react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { STORY_TYPE_OPTIONS } from '@/shared/config/filter-options';
import {
  canContainerHoldStoryType,
  useContainerKindsStore,
} from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import type { StoryType } from '@/types';
import '@/design-system/tokens/colors/ink-and-paper.css';
import '@/design-system/tokens/typography/newsreader-geist.css';
import '@/design-system/tokens/icons/phosphor.css';
import '@/design-system/tokens/atoms/button/minimal-squared.css';
import '@/design-system/tokens/atoms/input/filled-background.css';
import '@/design-system/tokens/spacing.css';
import '@/shared/components/FormModal.css';

interface CreateStoryModalProps {
  onClose: () => void;
  containerId?: string; // If provided, story will be created in this container
}

export function CreateStoryModal({ onClose, containerId }: CreateStoryModalProps) {
  const navigate = useNavigationStore((state) => state.navigate);
  const currentUniverse = useUniverseStore((state) => state.currentUniverse);
  const { createStory } = useStoriesStore();
  const { containers } = useContainersStore();
  const { kinds, error: kindsError, loadKinds } = useContainerKindsStore();

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    storyType: 'chapter' as StoryType,
    containerId: containerId || '', // Empty string means standalone
    targetWordCount: '',
    tags: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load containers on mount if universe is selected
  useEffect(() => {
    if (currentUniverse && containers.length === 0) {
      useContainersStore.getState().loadContainers(currentUniverse.id);
    }
  }, [currentUniverse, containers.length]);

  useEffect(() => {
    if (kinds.length === 0) {
      loadKinds();
    }
  }, [kinds.length, loadKinds]);

  // Offer containers of the current universe that can hold the chosen story type:
  // every grouping, and a work only when the chosen story type matches its part.
  const availableContainers = useMemo(
    () =>
      containers.filter(
        (container) =>
          container.universeId === currentUniverse?.id &&
          canContainerHoldStoryType(kinds, container.containerType, formData.storyType),
      ),
    [containers, currentUniverse, kinds, formData.storyType],
  );

  const generalError = errors.general || (kinds.length === 0 ? kindsError : null);

  const handleStoryTypeChange = (nextStoryType: StoryType) => {
    setFormData((prev) => {
      if (containerId || !prev.containerId) {
        return { ...prev, storyType: nextStoryType };
      }
      const selected = containers.find((container) => container.id === prev.containerId);
      const stillValid =
        selected !== undefined &&
        canContainerHoldStoryType(kinds, selected.containerType, nextStoryType);
      return {
        ...prev,
        storyType: nextStoryType,
        containerId: stillValid ? prev.containerId : '',
      };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const newErrors: Record<string, string> = {};
    if (!formData.title.trim()) {
      newErrors.title = 'Title is required';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    if (!currentUniverse) {
      setErrors({ general: 'No universe selected' });
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      const story = await createStory({
        universeId: currentUniverse.id,
        title: formData.title.trim(),
        description: formData.description.trim(),
        storyType: formData.storyType,
        notes: null,
        outline: null,
        targetWordCount: formData.targetWordCount ? parseInt(formData.targetWordCount, 10) : null,
        tags: formData.tags
          ? formData.tags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : null,
        color: null,
        seriesName: null,
        containerId: formData.containerId || null,
        variationType: null,
        parentVariationId: null,
      });

      if (formData.containerId) {
        useContainersStore.getState().invalidateChildren(formData.containerId);
      }

      navigate({ screen: 'story-editor', storyId: story.id });
      onClose();
    } catch (error) {
      console.error('Failed to create story:', error);
      setErrors({
        general: error instanceof Error ? error.message : 'Failed to create story',
      });
      setIsSubmitting(false);
    }
  };

  const titleId = 'create-story-modal-title';

  return (
    <div
      className="form-modal-overlay option-1 typo-1 icons-1 button-2 input-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="form-modal-dialog">
        {/* Header */}
        <div className="form-modal-header">
          <div>
            <h2 id={titleId} className="form-modal-title">
              Create story
            </h2>
          </div>
          <button
            className="btn btn-ghost btn-sm form-modal-close"
            onClick={onClose}
            aria-label="Close modal"
            type="button"
          >
            <X className="icon icon-base" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <div className="form-modal-body">
            {/* General Error */}
            {generalError && (
              <div role="alert" className="form-modal-error">
                {generalError}
              </div>
            )}

            {/* Container Selection (optional) */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="story-container">
                Container
              </label>
              <div className="input-wrapper">
                <select
                  id="story-container"
                  className="input-field input-base form-modal-select"
                  value={formData.containerId}
                  onChange={(e) => setFormData({ ...formData, containerId: e.target.value })}
                  disabled={!!containerId}
                >
                  <option value="">Standalone (no container)</option>
                  {availableContainers.map((container) => (
                    <option key={container.id} value={container.id}>
                      {container.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="input-helper">Optional: Add story to a container</div>
            </div>

            {/* Story Type */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="story-type">
                Story type
                <span className="required">*</span>
              </label>
              <div className="input-wrapper">
                <select
                  id="story-type"
                  className="input-field input-base form-modal-select"
                  value={formData.storyType}
                  onChange={(e) => handleStoryTypeChange(e.target.value as StoryType)}
                >
                  {STORY_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Title */}
            <div className={`input-group input-5 ${errors.title ? 'has-error' : ''}`}>
              <label className="input-label" htmlFor="story-title">
                Title
                <span className="required">*</span>
              </label>
              <div className="input-wrapper">
                <input
                  id="story-title"
                  type="text"
                  className="input-field input-base"
                  placeholder="Enter story title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>
              {errors.title && <div className="input-helper">{errors.title}</div>}
            </div>

            {/* Description */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="story-description">
                Description
              </label>
              <div className="input-wrapper">
                <textarea
                  id="story-description"
                  className="input-field input-base form-modal-textarea"
                  placeholder="Brief description of your story"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                />
              </div>
              <div className="input-helper">Optional description</div>
            </div>

            {/* Target Word Count */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="story-word-count">
                Target word count
              </label>
              <div className="input-wrapper">
                <input
                  id="story-word-count"
                  type="number"
                  className="input-field input-base"
                  placeholder="e.g., 80000"
                  value={formData.targetWordCount}
                  onChange={(e) => setFormData({ ...formData, targetWordCount: e.target.value })}
                  min="0"
                />
              </div>
              <div className="input-helper">Optional goal for story length</div>
            </div>

            {/* Tags */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="story-tags">
                Tags
              </label>
              <div className="input-wrapper">
                <input
                  id="story-tags"
                  type="text"
                  className="input-field input-base"
                  placeholder="fantasy, adventure, epic"
                  value={formData.tags}
                  onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                />
              </div>
              <div className="input-helper">Comma-separated tags</div>
            </div>
          </div>

          {/* Footer */}
          <div className="form-modal-footer">
            <button
              type="button"
              className="btn btn-ghost btn-base"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-base" disabled={isSubmitting}>
              {isSubmitting ? 'Creating...' : 'Create story'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
