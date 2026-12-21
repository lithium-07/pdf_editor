import { useCallback, useReducer } from 'react';

const LIMIT = 100;

// Undo history over a single immutable document state. Every change goes
// through `commit`. Consecutive commits with the same `coalesce` key (typing in
// one text box, nudging with arrow keys) merge into one undo step.
function reducer(state, action) {
  switch (action.type) {
    case 'reset':
      return { past: [], present: action.value, future: [], key: null };
    case 'commit': {
      const value = typeof action.value === 'function' ? action.value(state.present) : action.value;
      if (value === state.present) return state;
      if (action.coalesce && action.coalesce === state.key) {
        return { ...state, present: value, future: [] };
      }
      return { past: [...state.past, state.present].slice(-LIMIT), present: value, future: [], key: action.coalesce || null };
    }
    case 'undo':
      if (!state.past.length) return state;
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        future: [state.present, ...state.future],
        key: null,
      };
    case 'redo':
      if (!state.future.length) return state;
      return {
        past: [...state.past, state.present],
        present: state.future[0],
        future: state.future.slice(1),
        key: null,
      };
    default:
      return state;
  }
}

export function useHistory(initial) {
  const [state, dispatch] = useReducer(reducer, { past: [], present: initial, future: [], key: null });
  const commit = useCallback((value, opts = {}) => dispatch({ type: 'commit', value, coalesce: opts.coalesce }), []);
  const reset = useCallback(value => dispatch({ type: 'reset', value }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  return {
    present: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    commit, reset, undo, redo,
  };
}
