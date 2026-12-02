// The editor's ctx (openEdit …), as the kit hands it to item.actions: a field (Recent) has no other way to it.
let ctx = null
export const setEdCtx = (c) => { ctx = c }
export const edCtx = () => ctx
