class PlaybackNavigator extends HTMLElement {
  constructor(playbackEngine) {
    super();

    this.playbackEngine = playbackEngine;
    this.activeTab = 'comments';

    this.attachShadow({ mode: 'open' });
    this.shadowRoot.appendChild(this.getTemplate());
  }

  getTemplate() {
    const template = document.createElement('template');
    template.innerHTML = `
      <style>
        :host {
          height: 100%;
          display: block;
        }

        .tab {
          display: flex;
          justify-content: space-between;
          overflow-y: hidden;
          overflow-x: scroll;
          scrollbar-width: none;
          -ms-overflow-style: none;
          border-bottom: 1px solid gray;
        }
        .tab::-webkit-scrollbar {
          display: none;
        }

        .tabLink {
          background-color: inherit;
          font-size: inherit;
          color: inherit;
          border: 1px solid transparent;
          cursor: pointer;
          padding: 8px 10px;
          border-top-left-radius: .25rem;
          border-top-right-radius: .25rem;
        }

        .tabLink:hover {
          border: 1px solid gray;
          border-bottom: 1px solid transparent;
        }

        .tabLink.activeTab {
          background-color: rgb(31,31,31);
          border: 1px solid gray;
          border-bottom: none;
        }

        .subNavigatorsTab {
          height: calc(100% - 40px);
          word-wrap: break-word;
        }

        .inactive {
          display: none;
        }
      </style>
      
      <div class="tab">
        <span>
          <button class="tabLink checkpoints" title="Markers you can jump to">Checkpoints</button>
          <button class="tabLink pastes" title="Code that came from outside the playback">Pasted&nbsp;Code</button>
          <button class="tabLink comments activeTab">Comments</button>
          <button class="tabLink fileSystem">File&nbsp;System</button>
        </span>
        <st-options-menu></st-options-menu>
      </div>
      <div class="subNavigatorsTab"></div>`;

    return template.content.cloneNode(true);
  }

  connectedCallback() {
    const tabLinks = this.shadowRoot.querySelectorAll('.tabLink');
    tabLinks.forEach(tabLink => {
      tabLink.addEventListener('click', this.tabClick);
    });

    const subNavigatorsTab = this.shadowRoot.querySelector('.subNavigatorsTab');
    //create the sub-navigators
    const commentNavigator = new CommentNavigator(this.playbackEngine);
    subNavigatorsTab.appendChild(commentNavigator);

    const fileSystemNavigator = new FileSystemNavigator(this.playbackEngine);
    fileSystemNavigator.classList.add('inactive');
    subNavigatorsTab.appendChild(fileSystemNavigator);

    const checkpointNavigator = new CheckpointNavigator(this.playbackEngine);
    checkpointNavigator.classList.add('inactive');
    subNavigatorsTab.appendChild(checkpointNavigator);

    const pasteNavigator = new PasteNavigator(this.playbackEngine);
    pasteNavigator.classList.add('inactive');
    subNavigatorsTab.appendChild(pasteNavigator);
  }

  disconnectedCallback() {
    const tabLinks = this.shadowRoot.querySelectorAll('.tabLink');
    tabLinks.forEach(tabLink => {
      tabLink.removeEventListener('click', this.tabClick);
    });
  }

  tabClick = (event) => {
    const activeTab = this.shadowRoot.querySelector('.activeTab');
    //only handle the click if it is a new tab
    if(event.target !== activeTab) {
      //if there is an active tab, make in inactive
      if(activeTab) {
        activeTab.classList.remove('activeTab');
      }
      //make the clicked tab active
      event.target.classList.add('activeTab');

      //show only the navigator for the clicked tab
      const navigators = {
        comments: this.shadowRoot.querySelector('st-comment-navigator'),
        fileSystem: this.shadowRoot.querySelector('st-file-system-navigator'),
        checkpoints: this.shadowRoot.querySelector('st-checkpoint-navigator'),
        pastes: this.shadowRoot.querySelector('st-paste-navigator')
      };
      for(const tabName in navigators) {
        navigators[tabName].classList.toggle('inactive', !event.target.classList.contains(tabName));
        if(event.target.classList.contains(tabName)) {
          this.activeTab = tabName;
        }
      }
      //show the latest changes
      this.updateForPlaybackMovement();
    }
  }

  updateForCommentSelected() {
    const commentNavigator = this.shadowRoot.querySelector('st-comment-navigator');
    commentNavigator.updateForCommentSelected();
  }

  updateForPlaybackMovement() {
    //forward the message on to the fs tab if it is active
    if(this.activeTab === 'fileSystem') {
      const fileSystemNavigator = this.shadowRoot.querySelector('st-file-system-navigator');
      fileSystemNavigator.updateForPlaybackMovement();
    } else if(this.activeTab === 'checkpoints') { //the checkpoints tab is open
      const checkpointNavigator = this.shadowRoot.querySelector('st-checkpoint-navigator');
      checkpointNavigator.updateForPlaybackMovement();
    } else if(this.activeTab === 'pastes') { //the pasted code tab is open
      const pasteNavigator = this.shadowRoot.querySelector('st-paste-navigator');
      pasteNavigator.updateForPlaybackMovement();
    }
  }

  //the viewer added or removed one of their own markers
  updateForMarkers() {
    const checkpointNavigator = this.shadowRoot.querySelector('st-checkpoint-navigator');
    checkpointNavigator.updateForMarkers();
  }

  updateForFileSelected() {
    //forward the message on to the right tab
    if(this.activeTab === 'fileSystem') {
      const fileSystemNavigator = this.shadowRoot.querySelector('st-file-system-navigator');
      fileSystemNavigator.updateForFileSelected();
    } 
  }

  updateToDisplaySearchResults(searchResults){
    const commentNavigator = this.shadowRoot.querySelector('st-comment-navigator');
    commentNavigator.updateToDisplaySearchResults(searchResults);
  }

  updateForTitleChange(newTitle) {
    if(this.activeTab === 'comments') {
      const commentNavigator = this.shadowRoot.querySelector('st-comment-navigator');
      commentNavigator.updateForTitleChange(newTitle);
    }
  }
  updateTTSSpeed(speed) {
    const commentNavigator = this.shadowRoot.querySelector('st-comment-navigator');
    commentNavigator.updateTTSSpeed(speed);
  }
}

window.customElements.define('st-playback-navigator', PlaybackNavigator);