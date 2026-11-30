import type * as On from "./devOn.ts"

export const dev: boolean = false

export const checkKeys: typeof On.checkKeys = () => {}

export const checkPaths: typeof On.checkPaths = () => undefined

export const checkPlaced: typeof On.checkPlaced = () => {}

export const checkContent: typeof On.checkContent = () => {}

export const checkShown: typeof On.checkShown = () => {}

export const checkLayers: typeof On.checkLayers = () => {}

export const checkFallback: typeof On.checkFallback = () => {}

export const checkDeclarer: typeof On.checkDeclarer = () => {}

export const issuing: typeof On.issuing = () => {}

export const issued: typeof On.issued = () => {}

export const dirtied: typeof On.dirtied = () => {}

export const drawStart: typeof On.drawStart = () => {}

export const drawEnd: typeof On.drawEnd = () => {}

export const issuedRun: typeof On.issuedRun = () => {}

export const doom: typeof On.doom = () => {}

export const doomedBy: typeof On.doomedBy = () => undefined
