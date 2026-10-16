import { createContext, useCallback, useContext } from 'react'

// Confirmation pop-ups, text prompts and toasts, shown by <DialogProvider> (Dialogs.jsx).
export const DialogContext = createContext(null)

// confirm({ title, message, confirmLabel, danger }) -> Promise<boolean>
export function useConfirm() {
  const { ask } = useContext(DialogContext)
  return useCallback((options) => ask(options).then(Boolean), [ask])
}

// prompt({ title, message, input: 'default text', confirmLabel }) -> Promise<string | null>
export function usePrompt() {
  const { ask } = useContext(DialogContext)
  return useCallback((options) => ask({ input: '', ...options }), [ask])
}

// notify('Saved') or notify('Something failed', 'error')
export function useNotify() {
  return useContext(DialogContext).notify
}
