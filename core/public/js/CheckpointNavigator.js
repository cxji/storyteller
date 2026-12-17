//Lists the playback's markers (checkpoints) by name so the viewer can select
//one and jump to it. Includes the author's markers, dropped while recording,
//and the viewer's own markers, dropped while watching.
class CheckpointNavigator extends HTMLElement {
  constructor(playbackEngine) {
    super();

    this.playbackEngine = playbackEngine;

    this.attachShadow({ mode: 'open' });
    this.shadowRoot.appendChild(this.getTemplate());
  }

  getTemplate() {
    const template = document.createElement('template');
    template.innerHTML = `
      <style>
        .checkpoints {
          height: 100%;
          overflow-y: auto;
          word-wrap: break-word;
          scrollbar-width: thin;
          padding: 8px;
          box-sizing: border-box;
        }

        .empty {
          color: gray;
          font-style: italic;
          padding: 10px 4px;
        }

        .checkpoint {
          display: flex;
          align-items: center;
          gap: 8px;
          border: 1px solid gray;
          border-left-width: 4px;
          border-radius: 4px;
          padding: 8px;
          margin-bottom: 8px;
          cursor: pointer;
        }

        .checkpoint.author {
          border-left-color: #4FC3B5;
        }

        .checkpoint.viewer {
          border-left-color: #E6B800;
        }

        .checkpoint:hover {
          background-color: rgba(255, 255, 255, 0.08);
        }

        .checkpoint.current {
          background-color: rgba(255, 255, 255, 0.15);
        }

        .name {
          flex: 1 1 auto;
        }

        .source {
          font-size: .75em;
          color: gray;
        }

        .deleteMarker {
          flex: 0 0 auto;
          background: none;
          border: none;
          color: gray;
          cursor: pointer;
          font-size: 1em;
        }

        .deleteMarker:hover {
          color: white;
        }
      </style>
      <div class="checkpoints"></div>`;

    return template.content.cloneNode(true);
  }

  connectedCallback() {
    this.updateForMarkers();
  }

  //rebuilds the list (when markers are added/removed or the position changes)
  updateForMarkers() {
    const container = this.shadowRoot.querySelector('.checkpoints');
    container.innerHTML = '';

    const markers = this.playbackEngine.getAllMarkers();
    if(markers.length === 0) {
      const empty = document.createElement('div');
      empty.classList.add('empty');
      empty.textContent = 'No checkpoints yet. Use the marker below the editor in VSCode or to the right of the scrollbar in the playback to drop one.';
      container.appendChild(empty);
      return;
    }

    //the checkpoint the playback is currently sitting on (if any)
    const currentStop = this.playbackEngine.stopIndexForEvent(this.playbackEngine.currentEventIndex);

    markers.forEach(marker => {
      const isAuthor = marker.source === 'author';

      const row = document.createElement('div');
      row.classList.add('checkpoint', isAuthor ? 'author' : 'viewer');
      if(this.playbackEngine.stopIndexForEvent(marker.eventIndex) === currentStop) {
        row.classList.add('current');
      }
      row.setAttribute('title', 'Click to jump to this checkpoint');

      const name = document.createElement('span');
      name.classList.add('name');
      name.textContent = marker.label || (isAuthor ? 'Marker' : 'Your marker');
      row.appendChild(name);

      const source = document.createElement('span');
      source.classList.add('source');
      source.textContent = isAuthor ? 'author' : 'yours';
      row.appendChild(source);

      //viewers can remove their own markers; the author (running the editable
      //playback) can remove the saved ones
      const canDelete = !isAuthor || this.playbackEngine.playbackData.isEditable;
      if(canDelete) {
        const deleteButton = document.createElement('button');
        deleteButton.classList.add('deleteMarker');
        deleteButton.textContent = '✕';
        deleteButton.setAttribute('title', 'Remove this marker');
        deleteButton.addEventListener('click', event => {
          event.stopPropagation();
          this.deleteViewerMarker(marker);
        });
        row.appendChild(deleteButton);
      }

      row.addEventListener('click', () => this.jumpToMarker(marker));
      container.appendChild(row);
    });
  }

  updateForPlaybackMovement() {
    this.updateForMarkers();
  }

  //go to the point in the playback where the marker sits
  jumpToMarker(marker) {
    const stopIndex = this.playbackEngine.stopIndexForEvent(marker.eventIndex);
    const event = new CustomEvent('slide-to-position', {
      detail: {newPosition: this.playbackEngine.eventIndexForStop(stopIndex)},
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(event);
  }

  async deleteViewerMarker(marker) {
    if(marker.source === 'author') {
      const playbackData = this.playbackEngine.playbackData;
      if(await new ServerProxy().deleteMarkerFromServer(marker.id)) {
        playbackData.markers = (playbackData.markers || []).filter(m => m.id !== marker.id);
      }
    } else {
      const storage = window.storytellerLocalStorage;
      if(storage) {
        storage.deleteMarker(marker.eventId);
      }
    }
    //let the rest of the page (slider pips) know the markers changed
    const event = new CustomEvent('viewer-markers-changed', { bubbles: true, composed: true });
    this.dispatchEvent(event);
  }
}

window.customElements.define('st-checkpoint-navigator', CheckpointNavigator);
