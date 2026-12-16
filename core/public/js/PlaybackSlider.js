class PlaybackSlider extends HTMLElement {
  constructor(playbackEngine) {
    super();

    this.playbackEngine = playbackEngine;

    this.thumbWidth = 20;
    this.thumbBorderWidth = 1;
    this.totalThumbWidth = this.thumbWidth + (2 * this.thumbBorderWidth);

    this.attachShadow({ mode: 'open' });
    this.shadowRoot.appendChild(this.getTemplate());
  }

  getTemplate() {
    const template = document.createElement('template');
    template.innerHTML = `
      <style>
        .slider {
          -webkit-appearance: none;  
          border: 1px solid gray;
          margin: 20px 0px;
          appearance: none;
          width: 100%; 
          height: 9px; 
          background: rgb(76, 76, 76); 
          outline: none; 
          opacity: 0.7; 
          -webkit-transition: .2s; 
          transition: opacity .2s;
        }

        .slider:hover {
          opacity: 1;
        }

        .slider::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: ${this.thumbWidth}px;
          height: 20px; 
          background: #3B4C62;
          cursor: pointer; 
          border: ${this.thumbBorderWidth}px solid #C9E2F2;
          opacity: 1;
          border-radius: 2px;
        }
        
        .slider::-moz-range-thumb {
          width: ${this.thumbWidth}px; 
          height: 20px;
          background: #3B4C62;
          cursor: pointer; 
          border: ${this.thumbBorderWidth}px solid #C9E2F2;
          opacity: 1;
          border-radius: 2px;
        }

        .commentMarker {
          width: 2px;
          background-color: inherit;
          position: absolute;
          top: -10px;
          border-left: 2px solid #C9E2F2;
          opacity: .65;
          cursor: pointer;
        }

        .commentMarker:hover {
          opacity: 1.0;
        }

        .viewerMarker {
          width: 2px;
          background-color: inherit;
          position: absolute;
          top: -14px;
          height: 28px;
          border-left: 2px solid #E6B800;
          opacity: .8;
          cursor: pointer;
        }

        .viewerMarker:hover {
          opacity: 1.0;
        }

        .pips {
          position: relative; 
          width: calc(100% - ${this.totalThumbWidth}px); /* room for 1/2 thumb on each side */
          margin-left: ${(this.totalThumbWidth / 2)}px; /* start 1/2 a thumb from the left to push the pips under the thumb */
        }
      </style>
      <input type="range" class="slider" step="1"></input>
      <div class="pips"></div>`;

    return template.content.cloneNode(true);
  }

  connectedCallback() {
    this.buildSliderAndPips();
  }

  disconnectedCallback() {
    const commentMarkers = this.shadowRoot.querySelectorAll('.commentMarker');
    commentMarkers.forEach(commentMarker => {
      commentMarker.removeEventListener('click', this.addPipEventHandler);
    });
    const viewerMarkers = this.shadowRoot.querySelectorAll('.viewerMarker');
    viewerMarkers.forEach(viewerMarker => {
      viewerMarker.removeEventListener('click', this.addPipEventHandler);
    });
  }

  buildSliderAndPips() {
    const slider = this.shadowRoot.querySelector('.slider');
    //the slider moves between stops (the end of each change, so a paste is a
    //single position), not between individual characters
    slider.setAttribute('min', 0);
    slider.setAttribute('max', this.playbackEngine.getStops().length - 1);
    slider.value = this.playbackEngine.stopIndexForEvent(this.playbackEngine.currentEventIndex);
    //make sure the listener is only attached once when the slider is rebuilt
    slider.removeEventListener('input', this.sliderMoved);
    slider.addEventListener('input', this.sliderMoved);

    const pips = this.shadowRoot.querySelector('.pips');
    pips.innerHTML = "";
    
    //get all of the comment positions from the playback engine
    const commentGroupEventPosisitons = this.playbackEngine.commentInfo.commentGroupPositions;
    commentGroupEventPosisitons.forEach(pos => {
      //calculate the percentage offset for every comment
      const percentageOffset = this.getPercentageOffset(pos);
      const commentMarker = document.createElement('div');
      commentMarker.innerHTML = '&nbsp;'
      commentMarker.setAttribute('data-pos', pos);
      commentMarker.classList.add('commentMarker');

      //set the left offset to the percentage calculated above
      commentMarker.setAttribute('style', `left: ${percentageOffset >= 0 ? percentageOffset : 0.0}%`);
      commentMarker.addEventListener('click', this.addPipEventHandler);
      pips.appendChild(commentMarker);
    });

    //add the viewer's personal markers (stored per-viewer in local storage)
    this.buildViewerMarkerPips(pips);
  }

  //where an event falls along the slider (as a percentage), based on the
  //slider stop that reveals it
  getPercentageOffset(eventIndex) {
    const lastStop = this.playbackEngine.getStops().length - 1;
    if(lastStop <= 0) {
      return 0.0;
    }
    return (this.playbackEngine.stopIndexForEvent(eventIndex) / lastStop) * 100.0;
  }

  buildViewerMarkerPips(pips) {
    //the viewer markers are stored in the globally-available local storage manager
    const storage = window.storytellerLocalStorage;
    if(!storage) {
      return;
    }

    const markers = storage.getMarkers();
    Object.keys(markers).forEach(eventId => {
      //find where this marked event falls in the sequence of events
      const eventIndex = this.playbackEngine.eventIndexById[eventId];
      //skip markers whose event is no longer present
      if(eventIndex === undefined) {
        return;
      }

      //calculate the percentage offset the same way comment markers are placed
      const percentageOffset = this.getPercentageOffset(eventIndex);

      const viewerMarker = document.createElement('div');
      viewerMarker.innerHTML = '&nbsp;';
      viewerMarker.setAttribute('data-pos', eventIndex);
      viewerMarker.classList.add('viewerMarker');
      //show the label (and a hint to remove) on hover
      const label = markers[eventId].label;
      viewerMarker.setAttribute('title', (label ? `${label}\n` : '') + 'Your marker — click to jump here');
      viewerMarker.setAttribute('style', `left: ${percentageOffset >= 0 ? percentageOffset : 0.0}%`);
      viewerMarker.addEventListener('click', this.addPipEventHandler);
      pips.appendChild(viewerMarker);
    });
  }

  addPipEventHandler = event => {
    const slider = this.shadowRoot.querySelector('.slider');
    //a marker may sit in the middle of a change so go to the stop that reveals it
    const stopIndex = this.playbackEngine.stopIndexForEvent(Number(event.target.getAttribute('data-pos')));
    slider.value = stopIndex;
    this.sendEventSliderClick(this.playbackEngine.eventIndexForStop(stopIndex));
    event.preventDefault();
    event.stopPropagation();
  }

  sliderMoved = event => {
    //translate the slider stop to the event index it represents
    const newPosition = this.playbackEngine.eventIndexForStop(Number(event.target.value));
    this.sendEventSliderClick(newPosition);
  }

  updateForPlaybackMovement() {
    //if there is a different number of comment groups than before
    if(this.playbackEngine.mostRecentChanges.numberOfCommentGroupsChanged) {
      //rebuild
      this.buildSliderAndPips();
    } else { //the comment groups have not changed
      const slider = this.shadowRoot.querySelector('.slider');
      //if the playback has moved update the slider
      const stopIndex = this.playbackEngine.stopIndexForEvent(this.playbackEngine.currentEventIndex);
      if(Number(slider.value) !== stopIndex) {
        slider.value = stopIndex;
      }
    }
  }

  sendEventSliderClick(newPosition) {
    const event = new CustomEvent('slide-to-position', { 
      detail: {newPosition: newPosition}, 
      bubbles: true, 
      composed: true 
    });
    this.dispatchEvent(event);
  }
}

window.customElements.define('st-playback-slider', PlaybackSlider);