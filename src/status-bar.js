// src/status-bar.js

const vscode = require('vscode');
const { STATUS_BAR } = require('./constants');

/**
 * Reference to the status bar item
 */
let statusBarItem = null;

/**
 * Reference to the 'Add Marker' button item (only shown while Storyteller is active)
 */
let markerItem = null;

/**
 * Creates the status bar item if it doesn't exist
 */
function createStatusBarItem() {
    if (statusBarItem === null) {
        statusBarItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Left,
            STATUS_BAR.PRIORITY
        );
        statusBarItem.show();
    }
    return statusBarItem;
}

/**
 * Updates the status bar with the given configuration
 * @param {Object} config - Object with text, tooltip, and command properties
 */
function updateStatusBar(config) {
    const item = createStatusBarItem();
    item.text = config.text;
    item.tooltip = config.tooltip;
    item.command = config.command;
    //a warning shows with the status bar's warning color
    item.backgroundColor = config.warning ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;

    //the add marker button is only available while Storyteller is active
    if (config.showMarkerButton) {
        if (markerItem === null) {
            markerItem = vscode.window.createStatusBarItem(
                vscode.StatusBarAlignment.Left,
                STATUS_BAR.PRIORITY - 1
            );
            markerItem.text = STATUS_BAR.MARKER_BUTTON.text;
            markerItem.tooltip = STATUS_BAR.MARKER_BUTTON.tooltip;
            markerItem.command = STATUS_BAR.MARKER_BUTTON.command;
        }
        markerItem.show();
    } else if (markerItem !== null) {
        markerItem.hide();
    }
}

/**
 * Returns the status bar item (creates it if necessary)
 */
function getStatusBarItem() {
    return createStatusBarItem();
}

/**
 * Disposes the status bar item
 */
function disposeStatusBar() {
    if (statusBarItem !== null) {
        statusBarItem.dispose();
        statusBarItem = null;
    }
    if (markerItem !== null) {
        markerItem.dispose();
        markerItem = null;
    }
}

module.exports = {
    updateStatusBar,
    getStatusBarItem,
    disposeStatusBar
};