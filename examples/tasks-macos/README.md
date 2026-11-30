# Tasks for macOS

A three-pane notes and tasks app on [react-native-macos](https://github.com/microsoft/react-native-macos) 0.83: notebooks and tags in a Liquid Glass sidebar, the tasks of the notes they select, and the open note.

## Running

The commands run from this directory after `pnpm install` at the repository root, with Xcode and CocoaPods installed.

```sh
pnpm pods     # pod install in macos/
pnpm macos    # react-native run-macos: builds the Debug app, starts Metro and launches it
```

In the Nix development shell, put Apple's tools on the path and clear the compiler overrides before building:

```sh
export PATH="/usr/bin:$PATH"
unset CC CXX LD AR NM RANLIB SDKROOT
```

## Native pieces

- `macos/TasksViews` is a local pod of Fabric views. `TasksGlass` draws the sidebar on `NSGlassEffectView` from macOS 26, and on the sidebar material before it. `TasksCheckbox` is an `NSButton` checkbox with a `checked` prop and a `change` event. `TasksSegments` is an `NSSegmentedControl` with the capsule border shape and the tabs role, on dark-tinted `NSGlassEffectView`, with `labels`, `symbols`, `selected` and `momentary` props and a `change` event: the list's tabs, and the note's button groups. `TasksButton` is a round glass `NSButton` with an SF Symbol, with `symbol` and `label` props and an `activate` event (`press` is taken by the kit's touch handling). `TasksProgress` draws a ring around a pie in the accent colour, filled to its `value` prop, and reports itself to VoiceOver as a progress indicator. `TasksDragRegion` moves the window from the header rows, whose React views would otherwise take the mouse.
- `AppDelegate.swift` makes the window clear and puts Liquid Glass under a transparent React root (behind-window vibrancy before macOS 26), forces the dark appearance, and adds an empty unified toolbar so the traffic lights line up with the header rows.
- The icons are SF Symbols rendered to PNGs by `scripts/icons.swift` (`xcrun swift scripts/icons.swift`), and tinted where they're drawn.

## What to check

- The sidebar is glass, and the desktop shows through the window behind the task list.
- Clicking a checkbox, or a task's text in the note, completes the task in both the list and the note. The sidebar's Tasks count and the notes' progress pies follow. In an inactive window the first click on a checkbox only activates it, as in other Mac apps.
- All, Today and Upcoming filter the list by due date. Notebooks, tags, Inbox, Pinned and Archive select which notes it shows, and the search field narrows them.
- Quick Note adds a note to the Inbox and opens it. Typing in "Add a task" and pressing Return adds a task.
- The list's ⋯ button and the note's checklist button hide completed tasks. Aa cycles the text size, the window button hides the sidebar, and the pin button pins the note.
- Dragging an empty part of a header row moves the window, and double clicking it zooms.
