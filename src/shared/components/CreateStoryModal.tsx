/**
 * Create Story Modal
 *
 * Shared modal component for creating a new story from either the Stories list
 * or inside a container (work or grouping), with Ink & Paper styling.
 */

import { X } from '@phosphor-icons/react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { listContainers } from '@/shared/api/containers';
import { createStory as createStoryApi } from '@/shared/api/stories';
import { orderStoryTypeOptions } from '@/shared/config/filter-options';
import {
  canContainerHoldStoryType,
  useContainerKindsStore,
} from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { getErrorMessage } from '@/shared/utils/errorMessage';
import type { Container, CreateStoryInput, StoryDetail, StoryType } from '@/types';
import '@/design-system/tokens/colors/ink-and-paper.css';
import '@/design-system/tokens/typography/newsreader-geist.css';
import '@/design-system/tokens/icons/phosphor.css';
import '@/design-system/tokens/atoms/button/minimal-squared.css';
import '@/design-system/tokens/atoms/input/filled-background.css';
import '@/design-system/tokens/spacing.css';
import '@/shared/components/FormModal.css';

export interface CreateStoryModalProps {
  onClose: () => void;
  universeId: string | null;
  containers?: Container[];
  lockedContainer?: {
    id: string;
    title: string;
  };
  fixedStoryType?: StoryType | null;
  partLabel?: string | null;
  preferredStoryType?: StoryType | null;
  stayInContainer?: boolean;
  onCreateStory?: (input: CreateStoryInput) => Promise<StoryDetail>;
  onCreated?: (story: StoryDetail) => void;
}

export function CreateStoryModal({
  onClose,
  universeId,
  containers,
  lockedContainer,
  fixedStoryType = null,
  partLabel = null,
  preferredStoryType = null,
  stayInContainer = false,
  onCreateStory,
  onCreated,
}: CreateStoryModalProps) {
  const navigate = useNavigationStore((state) => state.navigate);
  const { kinds, error: kindsError, loadKinds } = useContainerKindsStore();

  const storyTypeOptions = useMemo(
    () => orderStoryTypeOptions(preferredStoryType),
    [preferredStoryType],
  );
  const initialStoryType = fixedStoryType ?? storyTypeOptions[0].value;

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    storyType: initialStoryType,
    containerId: '',
    targetWordCount: '',
    tags: '',
  });

  const [loadedContainers, setLoadedContainers] = useState<Container[]>([]);
  const [containersError, setContainersError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load containers when creating from outside a locked container and none were supplied.
  useEffect(() => {
    if (containers !== undefined || lockedContainer || !universeId) {
      return;
    }
    let cancelled = false;
    setContainersError(null);
    listContainers(universeId)
      .then((result) => {
        if (!cancelled) {
          setLoadedContainers(result);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setContainersError(getErrorMessage(error, 'Failed to load containers'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [containers, lockedContainer, universeId]);

  useEffect(() => {
    if (!lockedContainer && kinds.length === 0) {
      loadKinds();
    }
  }, [lockedContainer, kinds.length, loadKinds]);

  const resolvedContainers = containers ?? loadedContainers;

  // Offer containers of the current universe that can hold the chosen story type:
  // every grouping, and a work only when the chosen story type matches its part.
  const availableContainers = useMemo(
    () =>
      resolvedContainers.filter(
        (container) =>
          container.universeId === universeId &&
          canContainerHoldStoryType(kinds, container.containerType, formData.storyType),
      ),
    [resolvedContainers, universeId, kinds, formData.storyType],
  );

  const generalError =
    errors.general ||
    (!lockedContainer && kinds.length === 0 ? kindsError : null) ||
    (!lockedContainer ? containersError : null);

  const handleStoryTypeChange = (nextStoryType: StoryType) => {
    setFormData((prev) => {
      const selected = resolvedContainers.find((container) => container.id === prev.containerId);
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

    if (!universeId) {
      setErrors({ general: 'No universe selected' });
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    const persistStory = onCreateStory ?? createStoryApi;

    try {
      const story = await persistStory({
        universeId,
        title: formData.title.trim(),
        description: formData.description.trim(),
        storyType: fixedStoryType ?? formData.storyType,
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
        containerId: lockedContainer ? lockedContainer.id : formData.containerId || null,
        variationType: null,
        parentVariationId: null,
      });

      onCreated?.(story);
      if (!stayInContainer) {
        navigate({ screen: 'story-editor', storyId: story.id });
      }
      onClose();
    } catch (error) {
      console.error('Failed to create story:', error);
      setErrors({
        general: getErrorMessage(error, 'Failed to create story'),
      });
      setIsSubmitting(false);
    }
  };

  const actionLabel =
    fixedStoryType && partLabel
      ? `Add ${partLabel.toLowerCase()}`
      : lockedContainer
        ? 'Add story'
        : 'Create story';

  const titleId = 'create-story-modal-title';
  const descriptionId = lockedContainer ? 'create-story-modal-description' : undefined;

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
      aria-describedby={descriptionId}
    >
      <div className="form-modal-dialog">
        {/* Header */}
        <div className="form-modal-header">
          <div>
            <h2 id={titleId} className="form-modal-title">
              {actionLabel}
            </h2>
            {lockedContainer && (
              <p id={descriptionId} className="form-modal-subtitle">
                In {lockedContainer.title}
              </p>
            )}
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

            {/* Container Selection (when creating outside a locked container) */}
            {!lockedContainer && (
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
            )}

            {/* Story Type (hidden when fixed to a work's part) */}
            {!fixedStoryType && (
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
                    {storyTypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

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
              {isSubmitting ? 'Creating...' : actionLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
