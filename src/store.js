// Persistence: Supabase (shared, survives refresh for every viewer).
// Falls back to localStorage when Supabase keys are not configured.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && key ? createClient(url, key) : null;
const LS_KEY = 'campusfest-growth-state-v1';
const ROW_ID = 'main';

export const storageMode = supabase ? 'Supabase (shared database)' : 'Browser storage (this device only)';

export async function loadState() {
  if (supabase) {
    const { data, error } = await supabase.from('app_state').select('value').eq('id', ROW_ID).maybeSingle();
    if (error) throw new Error(`Database load failed: ${error.message}`);
    return data?.value || null;
  }
  try { return JSON.parse(localStorage.getItem(LS_KEY)); } catch { return null; }
}

export async function saveState(state) {
  if (supabase) {
    const { error } = await supabase.from('app_state').upsert({ id: ROW_ID, value: state, updated_at: new Date().toISOString() });
    if (error) throw new Error(`Database save failed: ${error.message}`);
    return;
  }
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
}
