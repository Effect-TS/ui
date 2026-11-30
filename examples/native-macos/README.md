# Native example for macOS

The screens of `examples/native`, run as a macOS app on [react-native-macos](https://github.com/microsoft/react-native-macos) 0.83. The Release build runs the pre-bundled example on macOS. Debug currently opens a blank window because Hermes lacks the `TextDecoder` global used during startup.

This example is separate from the Expo app because Expo has no macOS run target and the fork tracks React Native 0.83.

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
