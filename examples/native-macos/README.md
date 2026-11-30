# Native example for macOS

The screens of `examples/native`, run as a macOS app on [react-native-macos](https://github.com/microsoft/react-native-macos) 0.83. It is a spike for checking `@effect/ui-native` on macOS: the JavaScript bundles and compiles on Linux, and nothing here has been built or run on a Mac yet.

It is a separate app because Expo has no macOS run target, and react-native-macos tracks React Native 0.83 while `examples/native` uses 0.88. The `macos` directory is react-native-macos's own template, with one change: the bundle build phase sets `NODE_ENV=production` outside Debug, which `withEffectUi` needs to pre-bundle a release.

## Running

The commands run from this directory after `pnpm install` at the repository root, with Xcode and CocoaPods installed.

```sh
pnpm pods     # pod install in macos/
pnpm macos    # react-native run-macos: builds the Debug app, starts Metro and launches it
```

Or open `macos/EffectUi.xcworkspace` in Xcode and run the `EffectUi-macOS` scheme, with `pnpm start` in another terminal.

A Release build bundles the JavaScript itself. Build the scheme in the Release configuration, or check the bundle alone:

```sh
NODE_ENV=production pnpm bundle    # dist/main.jsbundle, 54 modules
```

## What to check

- The app launches with no red screen and shows the first screen.
- Clicking the counter increments it. Typing in the input updates the name, and Reset clears it.
- The list scrolls with a trackpad or wheel, the sticky header follows, and new rows fade in.
- The About link pushes the second screen with a slide, and the on-screen Back returns with the count intact.
- Resizing the window lays the screen out again.
- Editing `../native/src/App.ts` swaps the component in place and keeps its state.
- A Release build launches from the pre-bundled JavaScript.

## Not expected to work yet

- The `effect-ui://about` deep link: the template's `AppDelegate` doesn't register a URL scheme.
- Hover, key events, right click, focus rings and W3C pointer events. The line under the list that shows the last pointer event stays empty.
- Android Back and the iOS edge swipe have no macOS equivalent, so the on-screen Back is the only way back.
