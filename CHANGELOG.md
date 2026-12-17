# Change Log

All notable changes to the "test-extension" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [1.3.2]

- The playback viewer opens on the Checkpoints tab and keeps the viewer's chosen tab when the left pane refreshes
- Clearer message when there are no checkpoints yet

## [1.3.1]

- Fix: a paste that was not recorded (for example into a file outside a project) no longer causes the next typed character to be flagged as an external paste

## [1.3.0]

- The playback server uses the next free port (53141, 53142, ...) if its port is already taken

## [1.2.9]

- Pasted Code tab lists every outside paste, including ones not played yet (dimmed, code hidden until played); clicking one jumps to it

## [1.2.8]

- Several projects in one window: each folder named `project...` gets its own Storyteller recording automatically; other folders can be started from the command palette
- Each file belongs to one project; files outside every project are not tracked and the status bar shows a warning
- Only one playback is served at a time
- A shared `st-ignore.json` in the folder holding the projects applies to every project
- The developer name is asked once and reused for later projects

## [1.2.7]

- Copy/paste and AI-generated blocks appear all at once in playbacks; the slider moves between whole changes
- Pasted Code and Checkpoints tabs; external pastes are highlighted, internal copy/paste is not
- Author markers: "Add Marker" status bar button, saved in exports
- Fix: a new file could be missed when an unrelated file was deleted at the same moment
- Fix: multi-line and whole-line internal copy/paste was recorded as external

## [Unreleased]

- Initial release