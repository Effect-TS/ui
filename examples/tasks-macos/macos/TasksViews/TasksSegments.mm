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

class SegmentsProps final : public ViewProps {
 public:
  SegmentsProps() = default;
  SegmentsProps(const PropsParserContext &context, const SegmentsProps &source, const RawProps &rawProps)
      : ViewProps(context, source, rawProps),
        labels(convertRawProp(context, rawProps, "labels", source.labels, std::vector<std::string>{})),
        symbols(convertRawProp(context, rawProps, "symbols", source.symbols, std::vector<std::string>{})),
        selected(convertRawProp(context, rawProps, "selected", source.selected, -1)),
        momentary(convertRawProp(context, rawProps, "momentary", source.momentary, false))
  {
  }

  // Each segment's text, and its SF Symbol, which it shows instead when set.
  std::vector<std::string> labels{};
  std::vector<std::string> symbols{};
  int selected{-1};
  // Buttons that keep no selection, rather than tabs.
  bool momentary{false};
};

class SegmentsEventEmitter final : public ViewEventEmitter {
 public:
  using ViewEventEmitter::ViewEventEmitter;

  void onChange(int index) const
  {
    dispatchEvent("change", [index](jsi::Runtime &runtime) {
      auto payload = jsi::Object(runtime);
      payload.setProperty(runtime, "index", index);
      return payload;
    });
  }
};

} // namespace

extern const char TasksSegmentsName[] = "TasksSegments";
using SegmentsNode = ConcreteViewShadowNode<TasksSegmentsName, SegmentsProps, SegmentsEventEmitter>;
using SegmentsDescriptor = ConcreteComponentDescriptor<SegmentsNode>;

// A capsule segmented control on dark Liquid Glass from macOS 26, as a
// toolbar shows tabs or a group of buttons. It fills the view's width,
// centred in its height.
@interface TasksSegments : RCTViewComponentView
@end

@implementation TasksSegments {
  NSSegmentedControl *_control;
  NSView *_container;
}

+ (void)load
{
  [RCTComponentViewFactory.currentComponentViewFactory registerComponentViewClass:self];
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<SegmentsDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = SegmentsNode::defaultSharedProps();
    _control = [NSSegmentedControl new];
    _control.segmentDistribution = NSSegmentDistributionFill;
    _control.controlSize = NSControlSizeLarge;
    _control.target = self;
    _control.action = @selector(changed:);
    if (@available(macOS 26.0, *)) {
      _control.borderShape = NSControlBorderShapeCapsule;
      NSGlassEffectView *glass = [NSGlassEffectView new];
      // Untinted glass over the window's glass doubles the wallpaper's colour.
      glass.tintColor = [NSColor colorWithWhite:0 alpha:0.6];
      glass.contentView = _control;
      _container = glass;
    } else {
      _container = _control;
    }
    // A neutral selection, as a toolbar's tabs have, rather than the accent.
    if (@available(macOS 27.0, *)) {
      _control.role = NSSegmentedControlRoleTabs;
    }
    [self addSubview:_container];
  }
  return self;
}

- (void)updateProps:(const Props::Shared &)props oldProps:(const Props::Shared &)oldProps
{
  const auto &next = static_cast<const SegmentsProps &>(*props);
  _control.trackingMode = next.momentary ? NSSegmentSwitchTrackingMomentary : NSSegmentSwitchTrackingSelectOne;
  NSInteger count = MAX(next.labels.size(), next.symbols.size());
  if (_control.segmentCount != count) _control.segmentCount = count;
  for (NSInteger i = 0; i < count; i++) {
    NSString *label = i < (NSInteger)next.labels.size() ? RCTNSStringFromString(next.labels[i]) : @"";
    NSString *symbol = i < (NSInteger)next.symbols.size() ? RCTNSStringFromString(next.symbols[i]) : @"";
    NSImage *image = symbol.length > 0 ? [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:label]
                                       : nil;
    [_control setImage:image forSegment:i];
    [_control setLabel:image ? @"" : label forSegment:i];
    [_control setToolTip:label.length > 0 ? label : nil forSegment:i];
  }
  _control.selectedSegment = next.momentary ? -1 : next.selected;
  [super updateProps:props oldProps:oldProps];
  [self place];
}

- (void)updateLayoutMetrics:(const LayoutMetrics &)layoutMetrics
           oldLayoutMetrics:(const LayoutMetrics &)oldLayoutMetrics
{
  [super updateLayoutMetrics:layoutMetrics oldLayoutMetrics:oldLayoutMetrics];
  [self place];
}

- (void)place
{
  NSSize bounds = self.bounds.size;
  CGFloat height = MIN(_control.intrinsicContentSize.height, bounds.height);
  _container.frame = NSMakeRect(0, round((bounds.height - height) / 2), bounds.width, height);
  _control.frame = _container.bounds;
  if (@available(macOS 26.0, *)) {
    ((NSGlassEffectView *)_container).cornerRadius = height / 2;
  }
}

- (void)changed:(NSSegmentedControl *)sender
{
  if (_eventEmitter) {
    static_cast<const SegmentsEventEmitter &>(*_eventEmitter).onChange((int)sender.selectedSegment);
  }
}

@end
