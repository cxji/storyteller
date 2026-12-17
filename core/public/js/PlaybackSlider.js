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

        .authorMarker {
          width: 2px;
          background-color: inherit;
          position: absolute;
          top: -14px;
          height: 28px;
          border-left: 2px solid #4FC3B5;
          opacity: .9;
          cursor: pointer;
        }

        .authorMarker:hover {
          opacity: 1.0;
        }

        .markerTooltip {
          position: absolute;
          top: -52px;
          z-index: 20;
          padding: 3px 8px;
          border-radius: 3px;
          background-color: rgb(20, 20, 20);
          border: 1px solid gray;
          color: white;
          font-size: .85em;
          white-space: nowrap;
          max-width: 300px;
          overflow: hidden;
          text-overflow: ellipsis;
          pointer-events: none;
          display: none;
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
    const viewerMarkers = this.shadowRoot.querySelectorAll('.viewerMarker, .authorMarker');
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
      //no line for a comment at the very start (the playback description)
      if(this.playbackEngine.stopIndexForEvent(pos) === 0) {
        return;
      }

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
    //author markers (from the playback) and the viewer's own markers (from local storage)
    this.playbackEngine.getAllMarkers().forEach(marker => {
      const percentageOffset = this.getPercentageOffset(marker.eventIndex);
      const isAuthor = marker.source === 'author';
      const name = marker.label || (isAuthor ? 'Marker' : 'Your marker');

      const markerDiv = document.createElement('div');
      markerDiv.innerHTML = '&nbsp;';
      markerDiv.setAttribute('data-pos', marker.eventIndex);
      markerDiv.classList.add(isAuthor ? 'authorMarker' : 'viewerMarker');
      markerDiv.setAttribute('style', `left: ${percentageOffset >= 0 ? percentageOffset : 0.0}%`);
      markerDiv.addEventListener('click', this.addPipEventHandler);
      //show the marker's name right away when hovering over it
      markerDiv.addEventListener('mouseenter', () => this.showMarkerTooltip(name, percentageOffset));
      markerDiv.addEventListener('mouseleave', () => this.hideMarkerTooltip());
      pips.appendChild(markerDiv);
    });

    //one shared tooltip for all of the markers
    const tooltip = document.createElement('div');
    tooltip.classList.add('markerTooltip');
    pips.appendChild(tooltip);
  }

  showMarkerTooltip(name, percentageOffset) {
    const tooltip = this.shadowRoot.querySelector('.markerTooltip');
    if(!tooltip) {
      return;
    }
    tooltip.textContent = name;
    tooltip.style.left = `${percentageOffset}%`;
    //keep the tooltip on screen near either end of the slider
    tooltip.style.transform = percentageOffset < 12 ? 'translateX(0)' : (percentageOffset > 88 ? 'translateX(-100%)' : 'translateX(-50%)');
    tooltip.style.display = 'block';
  }

  hideMarkerTooltip() {
    const tooltip = this.shadowRoot.querySelector('.markerTooltip');
    if(tooltip) {
      tooltip.style.display = 'none';
    }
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