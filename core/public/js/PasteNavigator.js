//Lists the code that came from outside the playback (an external copy/paste,
//AI-generated code, a file dropped in) that has been played so far. It lives in
//its own tab in the left pane so it is not mixed in with the comments.
class PasteNavigator extends HTMLElement {
  constructor(playbackEngine) {
    super();

    this.playbackEngine = playbackEngine;
    //how many lines of a block to show before cutting it off
    this.maxPreviewLines = 15;
    //used to scroll only when the current block changes
    this.lastCurrentBlockStart = -1;

    this.attachShadow({ mode: 'open' });
    this.shadowRoot.appendChild(this.getTemplate());
  }

  getTemplate() {
    const template = document.createElement('template');
    template.innerHTML = `
      <style>
        .pasteBlocks {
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

        .pasteBlock {
          border: 1px solid rgb(173, 127, 219);
          border-left-width: 4px;
          border-radius: 4px;
          background-color: rgba(173, 127, 219, 0.10);
          margin-bottom: 10px;
          cursor: pointer;
        }

        .pasteBlock:hover {
          background-color: rgba(173, 127, 219, 0.2);
        }

        .pasteBlock.upcoming {
          opacity: .55;
          border-style: dashed;
        }

        .pasteBlock.upcoming:hover {
          opacity: .9;
        }

        .upcomingNote {
          padding: 6px 8px;
          font-size: .8em;
          color: gray;
          font-style: italic;
        }

        .pasteBlock.current {
          background-color: rgba(173, 127, 219, 0.28);
        }

        .pasteHeader {
          padding: 6px 8px;
          font-size: .85em;
          color: rgb(204, 176, 235);
          border-bottom: 1px solid rgba(173, 127, 219, 0.4);
        }

        .pasteCode {
          margin: 0;
          padding: 8px;
          overflow-x: auto;
          font-size: .85em;
          white-space: pre;
        }

        .more {
          padding: 0px 8px 6px 8px;
          font-size: .8em;
          color: gray;
        }
      </style>
      <div class="pasteBlocks"></div>`;

    return template.content.cloneNode(true);
  }

  connectedCallback() {
    this.updateForPlaybackMovement();
  }

  updateForPlaybackMovement() {
    const container = this.shadowRoot.querySelector('.pasteBlocks');
    container.innerHTML = '';

    const blocks = this.playbackEngine.getExternalPasteBlocks();
    if(blocks.length === 0) {
      const empty = document.createElement('div');
      empty.classList.add('empty');
      empty.textContent = 'There is no code from outside this playback (external copy/paste, AI-generated code, or files added whole).';
      container.appendChild(empty);
      return;
    }

    //the most recent block that has been played is the one to highlight
    let currentBlockIndex = -1;
    blocks.forEach((block, i) => {
      if(block.played) {
        currentBlockIndex = i;
      }
    });

    let currentBlockDiv = null;
    blocks.forEach((block, i) => {
      const blockDiv = document.createElement('div');
      blockDiv.classList.add('pasteBlock');
      if(i === currentBlockIndex) {
        blockDiv.classList.add('current');
        currentBlockDiv = blockDiv;
      }
      if(!block.played) {
        blockDiv.classList.add('upcoming');
      }
      blockDiv.setAttribute('title', block.played ? 'Click to jump to where this code appears' : 'Click to jump ahead to where this code appears');

      const header = document.createElement('div');
      header.classList.add('pasteHeader');
      const fileName = block.filePath ? block.filePath : 'a file';
      header.textContent = `${block.charCount} characters added at once to ${fileName}`;
      blockDiv.appendChild(header);

      //code that has not been played yet is not shown
      if(!block.played) {
        const note = document.createElement('div');
        note.classList.add('upcomingNote');
        note.textContent = 'Not played yet. Click to jump here.';
        blockDiv.appendChild(note);
        blockDiv.addEventListener('click', () => this.jumpToBlock(block));
        container.appendChild(blockDiv);
        return;
      }

      //show the start of the code
      const lines = block.text.split(/\r?\n/);
      const code = document.createElement('pre');
      code.classList.add('pasteCode');
      code.textContent = lines.slice(0, this.maxPreviewLines).join('\n');
      blockDiv.appendChild(code);

      if(lines.length > this.maxPreviewLines) {
        const more = document.createElement('div');
        more.classList.add('more');
        more.textContent = `... ${lines.length - this.maxPreviewLines} more lines`;
        blockDiv.appendChild(more);
      }

      blockDiv.addEventListener('click', () => this.jumpToBlock(block));
      container.appendChild(blockDiv);
    });

    //keep the current block in view (only when it changes, so scrolling is not fought)
    const currentStart = currentBlockIndex >= 0 ? blocks[currentBlockIndex].firstIndex : -1;
    if(currentBlockDiv && currentStart !== this.lastCurrentBlockStart) {
      currentBlockDiv.scrollIntoView({ block: 'nearest' });
    }
    this.lastCurrentBlockStart = currentStart;
  }

  //move the playback to the point where the whole block has appeared
  jumpToBlock(block) {
    const stopIndex = this.playbackEngine.stopIndexForEvent(block.lastIndex);
    const event = new CustomEvent('slide-to-position', {
      detail: {newPosition: this.playbackEngine.eventIndexForStop(stopIndex)},
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(event);
  }
}

window.customElements.define('st-paste-navigator', PasteNavigator);
