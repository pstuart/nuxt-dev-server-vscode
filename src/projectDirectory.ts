import * as path from 'path';
import * as vscode from 'vscode';
import { NUXT_CONFIG_FILES } from './constants';
import { debugLog, fileExists, getConfig, getErrorMessage, showWarning } from './utils';

async function hasNuxtConfig(dir: string): Promise<boolean> {
    for (const config of NUXT_CONFIG_FILES) {
        if (await fileExists(path.join(dir, config))) {
            return true;
        }
    }
    return false;
}

async function discoverProjects(root: string): Promise<string[]> {
    let files: readonly vscode.Uri[] = [];
    try {
        files = await vscode.workspace.findFiles(
            new vscode.RelativePattern(root, `**/{${NUXT_CONFIG_FILES.join(',')}}`),
            '**/{node_modules,.nuxt,.output}/**',
        );
    } catch (error) {
        debugLog('Could not discover Nuxt configurations:', getErrorMessage(error));
    }
    const dirs = files.map(file => path.dirname(path.resolve(root, file.fsPath)));
    if (dirs.includes(root) || (!dirs.length && await hasNuxtConfig(root))) {
        return [root];
    }
    return dirs;
}

/** Settings are relative to the workspace. Ask before choosing between multiple Nuxt apps. */
export async function resolveProjectDirectory(root: string): Promise<string | null> {
    const roots = [...new Set([root, ...(vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath)])];
    const configured = getConfig().projectDirectory.trim();
    const found: string[] = [];
    if (configured) {
        for (const folder of roots) {
            const dir = path.resolve(folder, configured);
            if (await hasNuxtConfig(dir)) {
                found.push(dir);
            }
        }
        if (!found.length) {
            await showWarning(`Configured project directory "${configured}" has no Nuxt configuration. Searching the workspace.`);
        }
    }
    const directories = found.length ? found : (await Promise.all(roots.map(discoverProjects))).flat();
    const choices = [...new Set(directories)].sort();
    if (choices.length < 2) {
        return choices[0] ?? null;
    }
    return (await vscode.window.showQuickPick(
        choices.map(dir => ({ label: path.relative(root, dir) || '.', dir })),
        { placeHolder: 'Select the Nuxt project directory' },
    ))?.dir ?? null;
}
