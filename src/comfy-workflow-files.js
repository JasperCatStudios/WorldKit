/**
 * ComfyUI workflows as files in SillyTavern's own workflow folder (data/<profile>/user/workflows), the same ones its
 * Image Generation extension and the Phone list.
 */
import { getRequestHeaders } from '../../../../../script.js';

/** Sent on window when a workflow file was added or taken away outside the Phone's settings. */
export const WORKFLOWS_CHANGED = 'worldkit-workflows-changed';

async function api(path, body) {
    const r = await fetch(`/api/sd/comfy/${path}`, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(body || {}) });
    if (!r.ok) throw new Error(`SillyTavern's workflow folder answered with an error (${r.status}).`);
    return r;
}

export const listWorkflowFiles = async () => (await (await api('workflows')).json()).map(String);
export const readWorkflowFile = async (file) => String(await (await api('workflow', { file_name: file })).json());
export const saveWorkflowFile = (file, text) => api('save-workflow', { file_name: file, workflow: text });
export const deleteWorkflowFile = (file) => api('delete-workflow', { file_name: file });
