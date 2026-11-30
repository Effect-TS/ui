// SF Symbols rendered by scripts/icons.swift, tinted where they're drawn.
import { Image } from "@effect/ui-native/kit"
import type * as Native from "@effect/ui-native/Native"
import archive from "./assets/archivebox.png"
import building from "./assets/building-columns.png"
import checklist from "./assets/checklist.png"
import search from "./assets/magnifyingglass.png"
import map from "./assets/map.png"
import mountain from "./assets/mountain-2.png"
import pin from "./assets/pin.png"
import snowflake from "./assets/snowflake.png"
import compose from "./assets/square-and-pencil.png"
import sun from "./assets/sun-max.png"
import tag from "./assets/tag.png"
import tram from "./assets/tram.png"
import inbox from "./assets/tray.png"
import waves from "./assets/water-waves.png"

export const icons = {
  archive,
  building,
  checklist,
  compose,
  inbox,
  map,
  mountain,
  pin,
  search,
  snowflake,
  sun,
  tag,
  tram,
  waves
}

export type IconName = keyof typeof icons

export const icon = <Msg>(
  h: Native.H<Msg>,
  name: IconName,
  color: Native.Color,
  size = 18
) =>
  Image(h, { source: icons[name] }).style({
    width: size,
    height: size,
    tintColor: color
  })
