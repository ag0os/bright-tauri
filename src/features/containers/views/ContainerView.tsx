/**
 * ContainerView
 *
 * Displays a single container and its children according to its container kind:
 * - Works (novel, screenplay) hold only their part type and offer a single add action.
 * - Groupings (series, collection) hold containers and stories together as two lists
 *   and offer "Add story" and "Add container".
 */

import {
  ArrowLeft,
  CaretDown,
  CaretUp,
  CircleNotch,
  FileText,
  Gear,
  Plus,
} from '@phosphor-icons/react';
import { type KeyboardEvent, useEffect, useState } from 'react';
import { CreateContainerModal } from '@/features/containers/components/CreateContainerModal';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { ContainerKindIcon } from '@/shared/components/ContainerKindIcon';
import { CreateStoryModal } from '@/shared/components/CreateStoryModal';
import { PageLayout } from '@/shared/components/PageLayout';
import { getStoryStatusLabel, getStoryTypeLabel } from '@/shared/config/filter-options';
import {
  findContainerKind,
  getContainerKindLabel,
  useContainerKindsStore,
} from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import type { Container, ContainerChildren, StorySummary } from '@/types';
import '@/design-system/tokens/colors/ink-and-paper.css';
import '@/design-system/tokens/typography/newsreader-geist.css';
import '@/design-system/tokens/icons/phosphor.css';
import '@/design-system/tokens/atoms/button/minimal-squared.css';
import '@/design-system/tokens/spacing.css';
import './ContainerView.css';

interface ContainerViewProps {
  containerId: string;
}

const handleRowKeyDown = (event: KeyboardEvent<HTMLDivElement>, onActivate: () => void) => {
  if (event.target !== event.currentTarget) {
    return;
  }

  if (event.key !== 'Enter' && event.key !== ' ') {
    return;
  }

  event.preventDefault();
  onActivate();
};

export function ContainerView({ containerId }: ContainerViewProps) {
  const navigate = useNavigationStore((state) => state.navigate);
  const goBack = useNavigationStore((state) => state.goBack);

  const {
    getContainer,
    loadContainerChildren,
    getContainerChildren,
    reorderChildren,
    error,
    childrenLoading,
  } = useContainersStore();

  const { kinds, isLoading: kindsLoading, error: kindsError, loadKinds } = useContainerKindsStore();

  const [container, setContainer] = useState<Container | null>(null);
  const [isLoadingContainer, setIsLoadingContainer] = useState(true);
  const [showCreateContainerModal, setShowCreateContainerModal] = useState(false);
  const [showCreateStoryModal, setShowCreateStoryModal] = useState(false);

  // Load container and children whenever containerId changes
  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      setIsLoadingContainer(true);
      setContainer(null);
      try {
        const loadedContainer = await getContainer(containerId);
        if (cancelled) return;
        setContainer(loadedContainer);
        await loadContainerChildren(containerId);
      } catch (err) {
        console.error('Failed to load container:', err);
      } finally {
        if (!cancelled) {
          setIsLoadingContainer(false);
        }
      }
    };

    loadData();
    return () => {
      cancelled = true;
    };
  }, [containerId, getContainer, loadContainerChildren]);

  // Ensure bundled container kinds are loaded
  useEffect(() => {
    if (kinds.length === 0) {
      loadKinds();
    }
  }, [kinds.length, loadKinds]);

  const children = getContainerChildren(containerId);
  const isChildrenLoading = childrenLoading[containerId] || false;

  const handleTabChange = (tab: 'stories' | 'universe') => {
    if (tab === 'universe') {
      navigate({ screen: 'universe-list' });
    } else {
      navigate({ screen: 'stories-list' });
    }
  };

  const handleContainerClick = (childContainer: Container) => {
    navigate({ screen: 'container-view', containerId: childContainer.id });
  };

  const handleStoryClick = (story: StorySummary) => {
    navigate({ screen: 'story-editor', storyId: story.id });
  };

  const handleMoveContainer = async (
    currentChildren: ContainerChildren,
    index: number,
    delta: -1 | 1,
  ) => {
    const target = index + delta;
    const containerIds = currentChildren.containers.map((c) => c.id);
    const storyIds = currentChildren.stories.map((s) => s.id);
    [containerIds[index], containerIds[target]] = [containerIds[target], containerIds[index]];

    await reorderChildren(containerId, containerIds, storyIds).catch(() => {
      // Error is stored in state and UI is reverted by the store
    });
  };

  const handleMoveStory = async (
    currentChildren: ContainerChildren,
    index: number,
    delta: -1 | 1,
  ) => {
    const target = index + delta;
    const containerIds = currentChildren.containers.map((c) => c.id);
    const storyIds = currentChildren.stories.map((s) => s.id);
    [storyIds[index], storyIds[target]] = [storyIds[target], storyIds[index]];

    await reorderChildren(containerId, containerIds, storyIds).catch(() => {
      // Error is stored in state and UI is reverted by the store
    });
  };

  if (isLoadingContainer || (kindsLoading && kinds.length === 0)) {
    return (
      <PageLayout activeTab="stories" onTabChange={handleTabChange}>
        <div className="option-1 typo-1 icons-1 container-view-centered">
          <CircleNotch className="icon icon-2xl container-view-spinner" />
          <p className="container-view-loading-text">Loading container...</p>
        </div>
      </PageLayout>
    );
  }

  if (!container) {
    return (
      <PageLayout activeTab="stories" onTabChange={handleTabChange}>
        <div className="option-1 typo-1 icons-1 button-2 container-view-centered">
          <p className="container-view-not-found">Container not found</p>
          <button type="button" className="btn btn-primary btn-base" onClick={goBack}>
            Go back
          </button>
        </div>
      </PageLayout>
    );
  }

  const currentKind = findContainerKind(kinds, container.containerType);
  const kindLabel = getContainerKindLabel(kinds, container.containerType);
  const isWork = currentKind?.category === 'work' && currentKind.partStoryType !== null;
  const isGrouping = currentKind?.category === 'grouping';

  const workAddLabel =
    isWork && currentKind.partLabel ? `Add ${currentKind.partLabel.toLowerCase()}` : 'Add story';
  const storiesHeading =
    isWork && currentKind.partPluralLabel ? currentKind.partPluralLabel : 'Stories';
  const emptyTitle =
    isWork && currentKind.partPluralLabel
      ? `No ${currentKind.partPluralLabel.toLowerCase()} yet`
      : 'No items yet';
  const emptyDescription =
    isWork && currentKind.partLabel
      ? `Start writing by adding your first ${currentKind.partLabel.toLowerCase()}.`
      : 'Add a story or container to start organizing.';

  const displayError =
    error ||
    (kinds.length === 0 ? kindsError : null) ||
    (kinds.length > 0 && !currentKind
      ? `Unknown container kind: ${container.containerType}`
      : null);

  return (
    <PageLayout activeTab="stories" onTabChange={handleTabChange}>
      <div className="option-1 typo-1 icons-1 button-2 container-view">
        {/* Header */}
        <div className="container-view-header">
          <button
            type="button"
            className="btn btn-ghost btn-sm container-view-back-btn"
            onClick={goBack}
            aria-label="Back"
            title="Back"
          >
            <ArrowLeft className="icon icon-base" />
          </button>

          <div className="container-view-heading-block">
            <div className="container-view-title-row">
              <ContainerKindIcon
                kindId={container.containerType}
                size={24}
                className="container-view-kind-icon"
              />
              <h1 className="container-view-title">{container.title}</h1>
              <span className="container-view-kind-pill">{kindLabel}</span>
            </div>
            {container.description && (
              <p className="container-view-description">{container.description}</p>
            )}
          </div>

          <div className="container-view-actions">
            <button
              type="button"
              className="btn btn-ghost btn-base"
              onClick={() => navigate({ screen: 'container-settings', containerId })}
              aria-label="Container settings"
              title="Container settings"
            >
              <Gear size={18} />
            </button>
            {isWork && (
              <button
                type="button"
                className="btn btn-primary btn-base"
                onClick={() => setShowCreateStoryModal(true)}
              >
                <Plus className="icon icon-base" />
                {workAddLabel}
              </button>
            )}
            {isGrouping && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-base"
                  onClick={() => setShowCreateStoryModal(true)}
                >
                  <Plus className="icon icon-base" />
                  Add story
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-base"
                  onClick={() => setShowCreateContainerModal(true)}
                >
                  <Plus className="icon icon-base" />
                  Add container
                </button>
              </>
            )}
          </div>
        </div>

        {/* Error Callout */}
        {displayError && (
          <div role="alert" className="container-view-error">
            {displayError}
          </div>
        )}

        {/* Loading Children */}
        {isChildrenLoading && (
          <div className="container-view-centered">
            <CircleNotch className="icon icon-2xl container-view-spinner" />
            <p className="container-view-loading-text">Loading children...</p>
          </div>
        )}

        {/* Children Lists */}
        {!isChildrenLoading && children && (
          <div className="container-view-content">
            {/* Child Containers Section */}
            {children.containers.length > 0 && (
              <section className="container-view-section">
                <h2 className="container-view-section-title">
                  Containers ({children.containers.length})
                </h2>
                <div className="container-view-list">
                  {children.containers.map((childContainer, index) => (
                    /* biome-ignore lint/a11y/useSemanticElements: the row contains native move buttons, so a wrapper button would create invalid nested buttons */
                    <div
                      key={childContainer.id}
                      role="button"
                      tabIndex={0}
                      className="container-view-row"
                      onClick={() => handleContainerClick(childContainer)}
                      onKeyDown={(event) => {
                        handleRowKeyDown(event, () => handleContainerClick(childContainer));
                      }}
                    >
                      <ContainerKindIcon
                        kindId={childContainer.containerType}
                        size={22}
                        className="container-view-row-icon"
                      />
                      <div className="container-view-row-main">
                        <div className="container-view-row-header">
                          <h3 className="container-view-row-title">{childContainer.title}</h3>
                          <span className="container-view-row-badge">
                            {getContainerKindLabel(kinds, childContainer.containerType)}
                          </span>
                        </div>
                        {childContainer.description && (
                          <p className="container-view-row-description">
                            {childContainer.description}
                          </p>
                        )}
                      </div>
                      <div className="container-view-row-controls">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleMoveContainer(children, index, -1);
                          }}
                          disabled={index === 0}
                          aria-label={`Move ${childContainer.title} up`}
                          title="Move up"
                        >
                          <CaretUp size={16} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleMoveContainer(children, index, 1);
                          }}
                          disabled={index === children.containers.length - 1}
                          aria-label={`Move ${childContainer.title} down`}
                          title="Move down"
                        >
                          <CaretDown size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Child Stories Section */}
            {children.stories.length > 0 && (
              <section className="container-view-section">
                <h2 className="container-view-section-title">
                  {storiesHeading} ({children.stories.length})
                </h2>
                <div className="container-view-list">
                  {children.stories.map((story, index) => (
                    /* biome-ignore lint/a11y/useSemanticElements: the row contains native move buttons, so a wrapper button would create invalid nested buttons */
                    <div
                      key={story.id}
                      role="button"
                      tabIndex={0}
                      className="container-view-row"
                      onClick={() => handleStoryClick(story)}
                      onKeyDown={(event) => {
                        handleRowKeyDown(event, () => handleStoryClick(story));
                      }}
                    >
                      <FileText size={22} className="container-view-row-icon" />
                      <div className="container-view-row-main">
                        <div className="container-view-row-header">
                          <h3 className="container-view-row-title">{story.title}</h3>
                          {!isWork && (
                            <span className="container-view-row-badge">
                              {getStoryTypeLabel(story.storyType)}
                            </span>
                          )}
                        </div>
                        <p className="container-view-row-meta">
                          <span className="container-view-word-count">
                            {story.wordCount.toLocaleString()} words
                          </span>
                          <span>·</span>
                          <span>{getStoryStatusLabel(story.status)}</span>
                        </p>
                      </div>
                      <div className="container-view-row-controls">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleMoveStory(children, index, -1);
                          }}
                          disabled={index === 0}
                          aria-label={`Move ${story.title} up`}
                          title="Move up"
                        >
                          <CaretUp size={16} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleMoveStory(children, index, 1);
                          }}
                          disabled={index === children.stories.length - 1}
                          aria-label={`Move ${story.title} down`}
                          title="Move down"
                        >
                          <CaretDown size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Empty State */}
            {children.containers.length === 0 && children.stories.length === 0 && (
              <div className="container-view-empty">
                <ContainerKindIcon
                  kindId={container.containerType}
                  size={48}
                  className="container-view-empty-icon"
                />
                <h2 className="container-view-empty-title">{emptyTitle}</h2>
                {(isWork || isGrouping) && (
                  <p className="container-view-empty-body">{emptyDescription}</p>
                )}
                {isWork && (
                  <button
                    type="button"
                    className="btn btn-primary btn-base"
                    onClick={() => setShowCreateStoryModal(true)}
                  >
                    <Plus className="icon icon-base" />
                    {workAddLabel}
                  </button>
                )}
                {isGrouping && (
                  <div className="container-view-empty-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-base"
                      onClick={() => setShowCreateStoryModal(true)}
                    >
                      <Plus className="icon icon-base" />
                      Add story
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-base"
                      onClick={() => setShowCreateContainerModal(true)}
                    >
                      <Plus className="icon icon-base" />
                      Add container
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {showCreateStoryModal && (
        <CreateStoryModal
          universeId={container.universeId}
          lockedContainer={{ id: container.id, title: container.title }}
          fixedStoryType={isWork ? currentKind.partStoryType : null}
          partLabel={isWork ? currentKind.partLabel : null}
          preferredStoryType={isGrouping ? currentKind.preferredStoryType : null}
          stayInContainer={true}
          onCreated={() => {
            loadContainerChildren(containerId);
          }}
          onClose={() => setShowCreateStoryModal(false)}
        />
      )}

      {showCreateContainerModal && (
        <CreateContainerModal
          parentContainer={{
            id: container.id,
            title: container.title,
            universeId: container.universeId,
          }}
          preferredKindId={isGrouping ? currentKind.preferredContainerKind : null}
          stayInContainer={true}
          onClose={() => {
            setShowCreateContainerModal(false);
            loadContainerChildren(containerId);
          }}
        />
      )}
    </PageLayout>
  );
}
