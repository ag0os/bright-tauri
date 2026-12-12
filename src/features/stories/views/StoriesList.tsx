/**
 * StoriesList View
 *
 * Displays all stories in the current universe with filtering, sorting, and search.
 */

import { Books, CircleNotch, FolderPlus, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { ContainerCard } from '@/features/containers/components/ContainerCard';
import { CreateContainerModal } from '@/features/containers/components/CreateContainerModal';
import { useContainersStore } from '@/features/containers/stores/useContainersStore';
import { DeleteStoryModal } from '@/features/stories/components/DeleteStoryModal';
import { StoryCard } from '@/features/stories/components/StoryCard';
import { useStoriesStore } from '@/features/stories/stores/useStoriesStore';
import { useUniverseStore } from '@/features/universe/stores/useUniverseStore';
import { CreateStoryModal } from '@/shared/components/CreateStoryModal';
import { PageLayout } from '@/shared/components/PageLayout';
import { STORY_TYPE_OPTIONS } from '@/shared/config/filter-options';
import { useContainerKindsStore } from '@/shared/stores/useContainerKindsStore';
import { useNavigationStore } from '@/shared/stores/useNavigationStore';
import type { Container, StorySummary, StoryType } from '@/types';
import '@/design-system/tokens/colors/ink-and-paper.css';
import '@/design-system/tokens/typography/newsreader-geist.css';
import '@/design-system/tokens/icons/phosphor.css';
import '@/design-system/tokens/atoms/button/minimal-squared.css';
import '@/design-system/tokens/atoms/input/filled-background.css';
import '@/design-system/tokens/spacing.css';

export function StoriesList() {
  const navigate = useNavigationStore((state) => state.navigate);
  const currentUniverse = useUniverseStore((state) => state.currentUniverse);

  const {
    isLoading,
    error,
    loadStories,
    createStory,
    deleteStory,
    updateStory,
    filters,
    setFilter,
    getFilteredAndSortedStories,
    setSorting,
    sortBy,
    sortOrder,
  } = useStoriesStore();

  const {
    containers,
    isLoading: containersLoading,
    error: containersError,
    loadContainers,
    deleteContainer,
    invalidateChildren,
    filters: containerFilters,
    setFilter: setContainerFilter,
    getFilteredContainers,
  } = useContainersStore();

  const {
    kinds: containerKinds,
    error: containerKindsError,
    loadKinds: loadContainerKinds,
  } = useContainerKindsStore();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCreateContainerModal, setShowCreateContainerModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [storyToDelete, setStoryToDelete] = useState<StorySummary | null>(null);
  const [deleteChildCount, setDeleteChildCount] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);
  const [containerToDelete, setContainerToDelete] = useState<Container | null>(null);
  const [showDeleteContainerModal, setShowDeleteContainerModal] = useState(false);
  const [isDeletingContainer, setIsDeletingContainer] = useState(false);

  // Load stories, containers, and container kinds on mount
  useEffect(() => {
    if (currentUniverse) {
      loadStories(currentUniverse.id);
      loadContainers(currentUniverse.id);
    }
  }, [currentUniverse, loadStories, loadContainers]);

  useEffect(() => {
    if (containerKinds.length === 0) {
      loadContainerKinds();
    }
  }, [containerKinds.length, loadContainerKinds]);

  const handleTabChange = (tab: 'stories' | 'universe') => {
    if (tab === 'universe') {
      navigate({ screen: 'universe-list' });
    }
  };

  const handleStoryClick = (story: StorySummary) => {
    // All stories are content now - always navigate to editor
    navigate({ screen: 'story-editor', storyId: story.id });
  };

  const handleDeleteStory = async (story: StorySummary) => {
    // Stories no longer have children (handled by containers)
    setStoryToDelete(story);
    setDeleteChildCount(0);
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async () => {
    if (!storyToDelete) return;

    setIsDeleting(true);
    try {
      await deleteStory(storyToDelete.id);
      // Close modal and reset state
      setShowDeleteModal(false);
      setStoryToDelete(null);
      setDeleteChildCount(0);
    } catch (error) {
      console.error('Failed to delete story:', error);
      // Keep modal open to show error (error is already in store)
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCancelDelete = () => {
    setShowDeleteModal(false);
    setStoryToDelete(null);
    setDeleteChildCount(0);
    setIsDeleting(false);
  };

  const handleToggleFavorite = async (story: StorySummary) => {
    try {
      // Note: Only pass favorite field - content is managed via DBV (versions/snapshots)
      await updateStory(story.id, {
        favorite: !story.favorite,
      });
    } catch (error) {
      console.error('Failed to toggle favorite:', error);
    }
  };

  const handleContainerClick = (container: Container) => {
    navigate({ screen: 'container-view', containerId: container.id });
  };

  const handleDeleteContainer = async (container: Container) => {
    setContainerToDelete(container);
    setShowDeleteContainerModal(true);
  };

  const handleConfirmDeleteContainer = async () => {
    if (!containerToDelete) return;

    setIsDeletingContainer(true);
    try {
      await deleteContainer(containerToDelete.id);
      setShowDeleteContainerModal(false);
      setContainerToDelete(null);
    } catch (error) {
      console.error('Failed to delete container:', error);
    } finally {
      setIsDeletingContainer(false);
    }
  };

  const handleCancelDeleteContainer = () => {
    setShowDeleteContainerModal(false);
    setContainerToDelete(null);
    setIsDeletingContainer(false);
  };

  // Get filtered and sorted stories (grouped view - top level only)
  // Filter to show only stories not in containers (root stories)
  const filteredStories = getFilteredAndSortedStories().filter((story) => !story.containerId);

  // Get root-level containers (no parentContainerId) with filtering applied
  const rootContainers = getFilteredContainers().filter((c) => !c.parentContainerId);

  // Stories no longer have children (that's handled by containers now)

  return (
    <PageLayout activeTab="stories" onTabChange={handleTabChange}>
      <div
        className="option-1 typo-1 icons-1 button-2 input-5"
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          padding: 'var(--spacing-6)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 'var(--spacing-6)',
          }}
        >
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--type-h2-size)',
              fontWeight: 'var(--type-h2-weight)',
              color: 'var(--fg1)',
              margin: 0,
            }}
          >
            Stories
          </h1>
          <div style={{ display: 'flex', gap: 'var(--spacing-3)' }}>
            <button
              type="button"
              className="btn btn-outline btn-base"
              onClick={() => setShowCreateContainerModal(true)}
              title={
                containerKinds.length > 0
                  ? `Create a container (${containerKinds.map((kind) => kind.label).join(', ')})`
                  : 'Create a container'
              }
            >
              <FolderPlus className="icon icon-base" />
              New Container
            </button>
            <button
              type="button"
              className="btn btn-primary btn-base"
              onClick={() => setShowCreateModal(true)}
              title="Create a standalone story"
            >
              <Plus className="icon icon-base" />
              New Story
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div
          style={{
            display: 'flex',
            gap: 'var(--spacing-3)',
            marginBottom: 'var(--spacing-6)',
            flexWrap: 'wrap',
          }}
        >
          {/* Search (unified for both containers and stories) */}
          <div className="input-group input-5" style={{ flex: '1', minWidth: '250px' }}>
            <div className="input-wrapper">
              <div className="input-icon-prefix">
                <MagnifyingGlass className="icon icon-base" />
              </div>
              <input
                type="text"
                className="input-field input-base has-prefix"
                placeholder="Search stories and containers..."
                value={filters.searchQuery}
                onChange={(e) => {
                  const value = e.target.value;
                  setFilter('searchQuery', value);
                  setContainerFilter('searchQuery', value);
                }}
              />
            </div>
          </div>

          {/* Filter by Container Type */}
          <div className="input-group input-5" style={{ minWidth: '150px' }}>
            <select
              className="input-field input-base"
              value={containerFilters.containerType || ''}
              onChange={(e) => setContainerFilter('containerType', e.target.value || null)}
            >
              <option value="">All Containers</option>
              {containerKinds.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Filter by Story Type */}
          <div className="input-group input-5" style={{ minWidth: '150px' }}>
            <select
              className="input-field input-base"
              value={filters.type || ''}
              onChange={(e) =>
                setFilter('type', e.target.value ? (e.target.value as StoryType) : null)
              }
            >
              <option value="">All Story Types</option>
              {STORY_TYPE_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Sort */}
          <div className="input-group input-5" style={{ minWidth: '150px' }}>
            <select
              className="input-field input-base"
              value={sortBy}
              onChange={(e) =>
                setSorting(e.target.value as 'lastEdited' | 'title' | 'wordCount', sortOrder)
              }
            >
              <option value="lastEdited">Last Edited</option>
              <option value="title">Title</option>
              <option value="wordCount">Word Count</option>
            </select>
          </div>

          {/* Sort Order */}
          <button
            type="button"
            className="btn btn-outline btn-base"
            onClick={() => setSorting(sortBy, sortOrder === 'asc' ? 'desc' : 'asc')}
            title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
          >
            {sortOrder === 'asc' ? '↑' : '↓'}
          </button>
        </div>

        {/* Error State */}
        {(error || containersError || containerKindsError) && (
          <div
            role="alert"
            style={{
              padding: 'var(--spacing-4)',
              backgroundColor: 'var(--error-soft)',
              color: 'var(--error)',
              borderRadius: '4px',
              marginBottom: 'var(--spacing-6)',
              fontFamily: 'var(--font-body)',
              fontSize: 'var(--fs-sm)',
            }}
          >
            {error || containersError || containerKindsError}
          </div>
        )}

        {/* Loading State */}
        {(isLoading || containersLoading) && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 1,
              gap: 'var(--spacing-3)',
            }}
          >
            <CircleNotch
              className="icon icon-2xl"
              style={{
                color: 'var(--accent)',
                animation: 'spin 1s linear infinite',
              }}
            />
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 'var(--fs-base)',
                color: 'var(--fg2)',
              }}
            >
              Loading...
            </p>
          </div>
        )}

        {/* Content Grid - Containers and Stories together */}
        {!isLoading &&
          !containersLoading &&
          (rootContainers.length > 0 || filteredStories.length > 0) && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
                gap: 'var(--spacing-6)',
                alignItems: 'start',
              }}
            >
              {rootContainers.map((container) => (
                <ContainerCard
                  key={container.id}
                  container={container}
                  onClick={handleContainerClick}
                  onDelete={handleDeleteContainer}
                />
              ))}
              {filteredStories.map((story) => (
                <StoryCard
                  key={story.id}
                  story={story}
                  onClick={handleStoryClick}
                  onDelete={handleDeleteStory}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          )}

        {/* Empty State */}
        {!isLoading &&
          !containersLoading &&
          filteredStories.length === 0 &&
          rootContainers.length === 0 && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 1,
                gap: 'var(--spacing-4)',
                textAlign: 'center',
              }}
            >
              <Books
                size={64}
                style={{
                  color: 'var(--fg2)',
                  opacity: 0.4,
                }}
              />
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'var(--type-h3-size)',
                  fontWeight: 'var(--type-h3-weight)',
                  color: 'var(--fg1)',
                  margin: 0,
                }}
              >
                No stories yet
              </h2>
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 'var(--fs-base)',
                  color: 'var(--fg2)',
                  maxWidth: '400px',
                }}
              >
                {filters.searchQuery || filters.type || filters.status
                  ? 'No stories match your filters. Try adjusting your search or filters.'
                  : 'Get started by creating your first story!'}
              </p>
              {!filters.searchQuery && !filters.type && !filters.status && (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => setShowCreateModal(true)}
                >
                  <Plus className="icon icon-base" />
                  Create Your First Story
                </button>
              )}
            </div>
          )}
      </div>

      {/* Create Container Modal */}
      {showCreateContainerModal && (
        <CreateContainerModal onClose={() => setShowCreateContainerModal(false)} />
      )}

      {/* Create Story Modal */}
      {showCreateModal && (
        <CreateStoryModal
          universeId={currentUniverse?.id ?? null}
          containers={containers}
          onCreateStory={createStory}
          onCreated={(story) => {
            if (story.containerId) {
              invalidateChildren(story.containerId);
            }
          }}
          onClose={() => setShowCreateModal(false)}
        />
      )}

      {/* Delete Story Modal */}
      <DeleteStoryModal
        isOpen={showDeleteModal}
        story={storyToDelete}
        childCount={deleteChildCount}
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
        isDeleting={isDeleting}
      />

      {/* Delete Container Modal */}
      {showDeleteContainerModal && containerToDelete && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              handleCancelDeleteContainer();
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-container-modal-title"
          aria-describedby="delete-container-modal-message"
        >
          <div
            className="card card-base option-1 typo-1 button-2"
            style={{
              maxWidth: '500px',
              padding: 'var(--spacing-6)',
            }}
          >
            <h2
              id="delete-container-modal-title"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'var(--type-h3-size)',
                fontWeight: 'var(--type-h3-weight)',
                color: 'var(--fg1)',
                margin: 0,
                marginBottom: 'var(--spacing-4)',
              }}
            >
              Delete Container?
            </h2>
            <p
              id="delete-container-modal-message"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 'var(--fs-base)',
                color: 'var(--fg2)',
                margin: 0,
                marginBottom: 'var(--spacing-6)',
              }}
            >
              Are you sure you want to delete "{containerToDelete.title}"? This action cannot be
              undone. All child containers and stories will also be deleted.
            </p>
            <div style={{ display: 'flex', gap: 'var(--spacing-3)', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-outline btn-base"
                onClick={handleCancelDeleteContainer}
                disabled={isDeletingContainer}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-base"
                onClick={handleConfirmDeleteContainer}
                disabled={isDeletingContainer}
                style={{
                  backgroundColor: 'var(--error)',
                }}
              >
                {isDeletingContainer ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Spinner animation */}
      <style>
        {`
          @keyframes spin {
            from {
              transform: rotate(0deg);
            }
            to {
              transform: rotate(360deg);
            }
          }
        `}
      </style>
    </PageLayout>
  );
}
