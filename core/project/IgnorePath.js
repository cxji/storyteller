'use strict';

const fs = require('fs');
const path = require('path');
const utilities = require('../utilities.js');

/*
 * This class is responsible for handling files and directories that should 
 * be ignored by storyteller. The user can (optionally) include a 
 * specification of files and directories to be ignored in a /st-ignore.json 
 * file in the storyteller project directory. When several projects live in
 * one folder, an st-ignore.json in that folder holds rules shared by all of
 * them.
 */
class IgnorePath {
    constructor(fullPathOfWorkspace, sharedIgnoreDirPath = null) {
        //the rules in the project's own st-ignore.json
        const projectData = this.readIgnoreFile(path.join(fullPathOfWorkspace, 'st-ignore.json'));
        //optional rules shared by every project (an st-ignore.json in the folder
        //that holds the projects), they apply to each project's own paths
        const sharedData = sharedIgnoreDirPath && sharedIgnoreDirPath !== fullPathOfWorkspace ?
            this.readIgnoreFile(path.join(sharedIgnoreDirPath, 'st-ignore.json')) : null;

        //if there are rules from either file
        if(projectData || sharedData) {
            //the project's rules are added to the shared ones
            this.stIgnoreData = {
                ignoredFileExtensions: [],
                ignoredFiles: [],
                ignoredDirectories: []
            };
            for(const data of [sharedData, projectData]) {
                if(data) {
                    this.stIgnoreData.ignoredFileExtensions.push(...data.ignoredFileExtensions);
                    this.stIgnoreData.ignoredFiles.push(...data.ignoredFiles);
                    this.stIgnoreData.ignoredDirectories.push(...data.ignoredDirectories);
                }
            }

            //indicate that there is ignore data for this project
            this.stIgnoreFileIsPresent = true;
        }
    }
    /*
     * Reads and cleans up an st-ignore.json file. Returns null if there is no
     * file and throws if it is malformed.
     */
    readIgnoreFile(fullPathToIgnoreFile) {
        if(!fs.existsSync(fullPathToIgnoreFile)) {
            return null;
        }
        try {
            //read the file and parse the data inside it into JSON
            const data = JSON.parse(fs.readFileSync(fullPathToIgnoreFile, 'utf8'));

            //handle the case of missing properties in the json file
            data.ignoredFileExtensions = data.ignoredFileExtensions || [];
            data.ignoredFiles = data.ignoredFiles || [];

            //make sure that the directory paths are normalized
            data.ignoredDirectories = (data.ignoredDirectories || []).map(dirPath => {
                return utilities.addEndingPathSeparator(utilities.normalizeSeparators(dirPath));
            });
            return data;
        } catch (ex) { 
            //st-ignore.json can't be read or is not well-formed json
            throw new Error(`st-ignore file cannot be read or is malformed JSON (${fullPathToIgnoreFile})`);
        }
    }
    /*
     * A relative path to a file or directory in the storyteller project is 
     * passed in and this method makes a determination whether the user 
     * wants it to be ignored or not.
     */
    ignoreThisFileOrDir(pathToFileOrDir) {
        //assume that the file or dir should NOT be ignored
        let retVal = false;
    
        //don't track anything in the /.storyteller directory
        if(pathToFileOrDir.startsWith(`${utilities.storytellerPathSeparator}.storyteller${utilities.storytellerPathSeparator}`)) { 
            retVal = true;
        //ignore changes to the file named /st-ignore.json in the project dir
        } else if(pathToFileOrDir === `${utilities.storytellerPathSeparator}st-ignore.json`) {
            retVal = true;
        } else if(pathToFileOrDir.startsWith(`${utilities.storytellerPathSeparator}.git${utilities.storytellerPathSeparator}`)) { 
            retVal = true;
        } else if(pathToFileOrDir.endsWith('.DS_Store')) {
            retVal = true;
        } else if(pathToFileOrDir.endsWith('.zip')) {
            retVal = true;
        //if there was a st-ignore file read in on startup
        } else if(this.stIgnoreFileIsPresent === true) {
            //pick apart the file/dir path
            const fileInfo = path.parse(pathToFileOrDir);

            //check to see if the file extension is on the blacklist
            if(this.stIgnoreData.ignoredFileExtensions.includes(fileInfo.ext)) {
                retVal = true;
            //check to see if the file name OR full path is on the blacklist
            } else if(this.stIgnoreData.ignoredFiles.includes(fileInfo.base) ||
                      this.stIgnoreData.ignoredFiles.includes(pathToFileOrDir)) {
                retVal = true;
            //check the directory blacklist
            } else { 
                //go through the ignored directories
                for(let i = 0;i < this.stIgnoreData.ignoredDirectories.length;i++) {
                    //if the path starts with any of the ignored directories it should be ignored
                    if(pathToFileOrDir.startsWith(this.stIgnoreData.ignoredDirectories[i])) {
                        retVal = true;
                        break;
                    }
                }
            }
        }
        return retVal;
    }    
}

module.exports = IgnorePath;