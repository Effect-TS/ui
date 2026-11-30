#import <AppKit/AppKit.h>
#import <React/RCTComponentViewFactory.h>
#import <React/RCTConversions.h>
#import <React/RCTViewComponentView.h>
#import <react/renderer/components/view/ConcreteViewShadowNode.h>
#import <react/renderer/components/view/ViewEventEmitter.h>
#import <react/renderer/components/view/ViewProps.h>
#import <react/renderer/core/ConcreteComponentDescriptor.h>
#import <react/renderer/core/propsConversions.h>

using namespace facebook;
using namespace facebook::react;

namespace {

class ButtonProps final : public ViewProps {
 public:
  ButtonProps() = default;
  ButtonProps(const PropsParserContext &context, const ButtonProps &source, const RawProps &rawProps)
      : ViewProps(context, source, rawProps),
        symbol(convertRawProp(context, rawProps, "symbol", source.symbol, std::string{})),
        label(convertRawProp(context, rawProps, "label", source.label, std::string{})),
        plain(convertRawProp(context, rawProps, "plain", source.plain, false))
  {
  }

  // An SF Symbol name.
  std::string symbol{};
  // What VoiceOver reads and the tooltip shows.
  std::string label{};
  // Just the symbol, with no glass behind it.
  bool plain{false};
};

class ButtonEventEmitter final : public ViewEventEmitter {
 public:
  using ViewEventEmitter::ViewEventEmitter;

  void onActivate() const
  {
    dispatchEvent("activate", [](jsi::Runtime &runtime) { return jsi::Object(runtime); });
  }
};

} // namespace

extern const char TasksButtonName[] = "TasksButton";
using ButtonNode = ConcreteViewShadowNode<TasksButtonName, ButtonProps, ButtonEventEmitter>;
using ButtonDescriptor = ConcreteComponentDescriptor<ButtonNode>;

// A circular AppKit button with an SF Symbol and the Liquid Glass bezel from
// macOS 26, centred in the view.
@interface TasksButton : RCTViewComponentView
@end

@implementation TasksButton {
  NSButton *_button;
}

+ (void)load
{
  [RCTComponentViewFactory.currentComponentViewFactory registerComponentViewClass:self];
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ButtonDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ButtonNode::defaultSharedProps();
    _button = [NSButton new];
    _button.title = @"";
    _button.imagePosition = NSImageOnly;
    _button.controlSize = NSControlSizeLarge;
    _button.target = self;
    _button.action = @selector(pressed:);
    if (@available(macOS 26.0, *)) {
      _button.bezelStyle = NSBezelStyleGlass;
      _button.borderShape = NSControlBorderShapeCircle;
      // Grey keeps glass on the window's glass from doubling the wallpaper's
      // colour, and matches the segments' tinted glass.
      _button.bezelColor = [NSColor colorWithWhite:0.45 alpha:0.4];
    } else {
      _button.bezelStyle = NSBezelStyleCircular;
    }
    [self addSubview:_button];
  }
  return self;
}

- (void)updateProps:(const Props::Shared &)props oldProps:(const Props::Shared &)oldProps
{
  const auto &next = static_cast<const ButtonProps &>(*props);
  NSString *label = RCTNSStringFromString(next.label);
  _button.image = [NSImage imageWithSystemSymbolName:RCTNSStringFromString(next.symbol)
                            accessibilityDescription:label];
  _button.toolTip = label.length > 0 ? label : nil;
  _button.bordered = !next.plain;
  _button.contentTintColor = next.plain ? NSColor.secondaryLabelColor : nil;
  [super updateProps:props oldProps:oldProps];
}

- (void)updateLayoutMetrics:(const LayoutMetrics &)layoutMetrics
           oldLayoutMetrics:(const LayoutMetrics &)oldLayoutMetrics
{
  [super updateLayoutMetrics:layoutMetrics oldLayoutMetrics:oldLayoutMetrics];
  NSSize bounds = self.bounds.size;
  CGFloat side = MIN(bounds.width, bounds.height);
  _button.frame = NSMakeRect(round((bounds.width - side) / 2), round((bounds.height - side) / 2), side, side);
}

- (void)pressed:(NSButton *)sender
{
  if (_eventEmitter) {
    static_cast<const ButtonEventEmitter &>(*_eventEmitter).onActivate();
  }
}

@end
