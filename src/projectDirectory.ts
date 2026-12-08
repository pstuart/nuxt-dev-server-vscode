import * as path from 'path';
import * as vscode from 'vscode';
import { NUXT_CONFIG_FILES } from './constants';
import { debugLog, fileExists, getErrorMessage, showWarning } from './utils';

async function hasNuxtConfig(dir: string): Promise<boolean> {
    for (const config of NUXT_CONFIG_FILES) {
        if (await fileExists(path.join(dir, config))) return true;
    }
    return false;
}

/** Resolve settings relative to the workspace, and disambiguate monorepo apps. */
export async function resolveProjectDirectory(root: string): Promise<string | null> {
    const configured = vscode.workspace.getConfiguration('nuxt-dev-server').get<string>('projectDirectory', '').trim();
    if (configured) {
        const dir = path.resolve(root, configured);
        if (await hasNuxtConfig(dir)) return dir;
        await showWarning(`Configured project directory "${configured}" has no Nuxt configuration. Searching the workspace.`);
    }
    let files: readonly vscode.Uri[] = [];
    try {
        files = await vscode.workspace.findFiles(
            new vscode.RelativePattern(root, `**/{${NUXT_CONFIG_FILES.join(',')}}`),
            '**/{node_modules,.nuxt,.output}/**',
        );
    } catch (error) {
        debugLog('Could not discover Nuxt configurations:', getErrorMessage(error));
    }
    const dirs = [...new Set(files.map(file => path.dirname(path.resolve(root, file.fsPath))))].sort();
    if (dirs.includes(root)) return root;
    if (!dirs.length) return (await hasNuxtConfig(root)) ? root : null;
    if (dirs.length === 1) return dirs[0];
    return (await vscode.window.showQuickPick(
        dirs.map(dir => ({ label: path.relative(root, dir), dir })),
        { placeHolder: 'Select the Nuxt project directory' },
    ))?.dir ?? null;
}
