/**
 * Story Settings View
 *
 * Full-page view for editing story metadata after creation.
 * Allows users to update title, description, story type, and target word count.
 */

import { ArrowLeft } from '@phosphor-icons/react';
import { type FormEvent, useEffect, useState } from 'react';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { getContainer } from '@/shared/api/containers';
import { STORY_TYPE_OPTIONS } from '@/shared/config/filter-options';
import { findContainerKind, useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { useToastStore } from '@/shared/stores/useToastStore';
import { getErrorMessage } from '@/shared/utils/errorMessage';
import type { StoryType } from '@/types';
import '@/design-system/tokens/colors/ink-and-paper.css';
import '@/design-system/tokens/typography/newsreader-geist.css';
import '@/design-system/tokens/icons/phosphor.css';
import '@/design-system/tokens/atoms/button/minimal-squared.css';
import '@/design-system/tokens/atoms/input/filled-background.css';
import '@/design-system/tokens/spacing.css';
import '@/features/settings/views/SettingsPage.css';

export function StorySettings() {
  const currentRoute = useNavigationStore((state) => state.currentRoute);
  const goBack = useNavigationStore((state) => state.goBack);
  const canGoBack = useNavigationStore((state) => state.canGoBack);
  const navigate = useNavigationStore((state) => state.navigate);
  const getStory = useStoriesStore((state) => state.getStory);
  const updateStory = useStoriesStore((state) => state.updateStory);
  const showSuccess = useToastStore((state) => state.success);
  const showError = useToastStore((state) => state.error);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState<{
    title: string;
    description: string;
    storyType: StoryType;
    targetWordCount: string;
  } | null>(null);
  const [savedStoryType, setSavedStoryType] = useState<StoryType | null>(null);
  const [lockedWorkPart, setLockedWorkPart] = useState<StoryType | null>(null);
  const [containerLoadError, setContainerLoadError] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Extract story ID from route
  const storyId = currentRoute.screen === 'story-settings' ? currentRoute.storyId : null;

  // Load story (and parent container + kinds when story belongs to a container) on mount
  useEffect(() => {
    if (!storyId) return;

    const loadStoryData = async () => {
      setIsLoading(true);
      setLockedWorkPart(null);
      setContainerLoadError(null);
      try {
        const loadedStory = await getStory(storyId);
        setSavedStoryType(loadedStory.storyType);
        setFormData({
          title: loadedStory.title,
          description: loadedStory.description,
          storyType: loadedStory.storyType,
          targetWordCount: loadedStory.targetWordCount?.toString() || '',
        });

        if (loadedStory.containerId) {
          try {
            const existingKinds = useContainerKindsStore.getState().kinds;
            const [parentContainer, loadedKinds] = await Promise.all([
              getContainer(loadedStory.containerId),
              existingKinds.length > 0
                ? Promise.resolve(existingKinds)
                : useContainerKindsStore.getState().loadKinds(),
            ]);

            if (loadedKinds.length === 0) {
              const kindsError = useContainerKindsStore.getState().error;
              setContainerLoadError(kindsError || 'Failed to load container kinds');
            } else {
              const parentKind = findContainerKind(loadedKinds, parentContainer.containerType);
              if (parentKind?.category === 'work' && parentKind.partStoryType) {
                setLockedWorkPart(parentKind.partStoryType);
              }
            }
          } catch (error) {
            const message = getErrorMessage(error, 'Failed to load parent container');
            setContainerLoadError(message);
          }
        }
      } catch (error) {
        const message = getErrorMessage(error, 'Failed to load story');
        showError(message);
      } finally {
        setIsLoading(false);
      }
    };

    loadStoryData();
  }, [storyId, getStory, showError]);

  const handleBack = () => {
    if (canGoBack()) {
      goBack();
    } else {
      navigate({ screen: 'stories-list' });
    }
  };

  const handleCancel = () => {
    handleBack();
  };

  if (isLoading) {
    return (
      <div className="settings-page">
        <div className="settings-page__loading">Loading story settings...</div>
      </div>
    );
  }

  if (!formData) {
    return (
      <div className="settings-page">
        <div className="settings-page__error">Story not found</div>
      </div>
    );
  }

  const storyTypeOptions = containerLoadError
    ? STORY_TYPE_OPTIONS.filter((option) => option.value === formData.storyType)
    : lockedWorkPart
      ? STORY_TYPE_OPTIONS.filter(
          (option) => option.value === lockedWorkPart || option.value === savedStoryType,
        )
      : STORY_TYPE_OPTIONS;

  const generalError = errors.general || containerLoadError;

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

    if (!storyId) {
      showError('Story ID not found');
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      await updateStory(storyId, {
        title: formData.title.trim(),
        description: formData.description.trim(),
        storyType: formData.storyType,
        targetWordCount: formData.targetWordCount ? parseInt(formData.targetWordCount, 10) : null,
      });

      showSuccess('Story settings updated');
      handleBack();
    } catch (error) {
      console.error('Failed to update story settings:', error);
      showError(getErrorMessage(error, 'Failed to update story settings'));
      setIsSubmitting(false);
    }
  };

  return (
    <div className="settings-page option-1 typo-1 icons-1 button-2 input-5">
      {/* Header */}
      <div className="settings-page__header">
        <button
          type="button"
          className="settings-page__back-button"
          onClick={handleBack}
          aria-label="Go back"
          title="Back"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="settings-page__header-content">
          <h1 className="settings-page__title">Story settings</h1>
          <p className="settings-page__subtitle">Edit story metadata</p>
        </div>
      </div>

      {/* Form */}
      <div className="settings-page__content">
        <form onSubmit={handleSubmit}>
          <div className="settings-page__form-fields">
            {/* General Error */}
            {generalError && (
              <div role="alert" className="settings-page__error-banner">
                {generalError}
              </div>
            )}

            {/* Story Type */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="story-type">
                Story type
                <span className="required">*</span>
              </label>
              <div className="input-wrapper">
                <select
                  id="story-type"
                  className="input-field input-base"
                  value={formData.storyType}
                  onChange={(e) =>
                    setFormData({ ...formData, storyType: e.target.value as StoryType })
                  }
                  disabled={isSubmitting || !!containerLoadError}
                >
                  {storyTypeOptions.map((option) => (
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
                  disabled={isSubmitting}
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
                  className="input-field input-base"
                  placeholder="Brief description of your story"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                  disabled={isSubmitting}
                  style={{
                    resize: 'vertical',
                    minHeight: '80px',
                  }}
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
                  disabled={isSubmitting}
                  min="0"
                />
              </div>
              <div className="input-helper">Optional goal for story length</div>
            </div>
          </div>

          {/* Footer */}
          <div className="settings-page__footer">
            <button
              type="button"
              className="btn btn-ghost btn-base"
              onClick={handleCancel}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-base" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
