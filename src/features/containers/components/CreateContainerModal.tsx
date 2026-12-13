/**
 * Create Container Modal
 *
 * Modal component for creating a new container using the bundled container-kinds definition.
 */

import { X } from '@phosphor-icons/react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import {
  orderContainerKinds,
  useContainerKindsStore,
} from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import { getErrorMessage } from '@/shared/utils/errorMessage';
import '@/design-system/tokens/colors/ink-and-paper.css';
import '@/design-system/tokens/typography/newsreader-geist.css';
import '@/design-system/tokens/icons/phosphor.css';
import '@/design-system/tokens/atoms/button/minimal-squared.css';
import '@/design-system/tokens/atoms/input/filled-background.css';
import '@/design-system/tokens/spacing.css';
import '@/shared/components/FormModal.css';

interface CreateContainerModalProps {
  onClose: () => void;
  parentContainer?: {
    id: string;
    title: string;
    universeId: string;
  };
  preferredKindId?: string | null;
  stayInContainer?: boolean;
}

export function CreateContainerModal({
  onClose,
  parentContainer,
  preferredKindId,
  stayInContainer = false,
}: CreateContainerModalProps) {
  const navigate = useNavigationStore((state) => state.navigate);
  const currentUniverse = useUniverseStore((state) => state.currentUniverse);
  const { createContainer } = useContainersStore();
  const { kinds, isLoading: kindsLoading, error: kindsError, loadKinds } = useContainerKindsStore();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [containerType, setContainerType] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (kinds.length === 0) {
      loadKinds();
    }
  }, [kinds.length, loadKinds]);

  const orderedKinds = useMemo(
    () => orderContainerKinds(kinds, preferredKindId),
    [kinds, preferredKindId],
  );
  const selectedContainerType = containerType || orderedKinds[0]?.id || '';
  const hasKinds = orderedKinds.length > 0;
  const generalError = errors.general || (!hasKinds ? kindsError : null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const newErrors: Record<string, string> = {};
    if (!title.trim()) {
      newErrors.title = 'Title is required';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const targetUniverseId = parentContainer?.universeId ?? currentUniverse?.id ?? null;
    if (!targetUniverseId) {
      setErrors({ general: 'No universe selected' });
      return;
    }

    if (!selectedContainerType) {
      setErrors({ general: kindsError || 'Container types are unavailable' });
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      const container = await createContainer({
        universeId: targetUniverseId,
        parentContainerId: parentContainer?.id || null,
        containerType: selectedContainerType,
        title: title.trim(),
        description: description.trim() || null,
        order: null,
      });

      if (!stayInContainer) {
        navigate({ screen: 'container-view', containerId: container.id });
      }
      onClose();
    } catch (error) {
      console.error('Failed to create container:', error);
      setErrors({
        general: getErrorMessage(error, 'Failed to create container'),
      });
      setIsSubmitting(false);
    }
  };

  const titleId = 'create-container-modal-title';
  const descriptionId = parentContainer ? 'create-container-modal-description' : undefined;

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
              Create container
            </h2>
            {parentContainer && (
              <p id={descriptionId} className="form-modal-subtitle">
                Adding to: {parentContainer.title}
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

            {/* Container Type */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="container-type">
                Container type
                <span className="required">*</span>
              </label>
              <div className="input-wrapper">
                <select
                  id="container-type"
                  className="input-field input-base form-modal-select"
                  value={selectedContainerType}
                  onChange={(e) => setContainerType(e.target.value)}
                  disabled={!hasKinds || isSubmitting}
                >
                  {hasKinds ? (
                    orderedKinds.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))
                  ) : (
                    <option value="">
                      {kindsLoading ? 'Loading container types...' : 'Unavailable'}
                    </option>
                  )}
                </select>
              </div>
            </div>

            {/* Title */}
            <div className={`input-group input-5 ${errors.title ? 'has-error' : ''}`}>
              <label className="input-label" htmlFor="container-title">
                Title
                <span className="required">*</span>
              </label>
              <div className="input-wrapper">
                <input
                  id="container-title"
                  type="text"
                  className="input-field input-base"
                  placeholder="Enter container title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              {errors.title && <div className="input-helper">{errors.title}</div>}
            </div>

            {/* Description */}
            <div className="input-group input-5">
              <label className="input-label" htmlFor="container-description">
                Description
              </label>
              <div className="input-wrapper">
                <textarea
                  id="container-description"
                  className="input-field input-base form-modal-textarea"
                  placeholder="Brief description of this container"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                />
              </div>
              <div className="input-helper">Optional description</div>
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
            <button
              type="submit"
              className="btn btn-primary btn-base"
              disabled={!hasKinds || isSubmitting}
            >
              {isSubmitting ? 'Creating...' : 'Create container'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
