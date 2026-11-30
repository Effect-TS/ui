#import <AppKit/AppKit.h>
#import <React/RCTComponentViewFactory.h>
#import <React/RCTViewComponentView.h>
#import <react/renderer/components/view/ConcreteViewShadowNode.h>
#import <react/renderer/components/view/ViewEventEmitter.h>
#import <react/renderer/components/view/ViewProps.h>
#import <react/renderer/core/ConcreteComponentDescriptor.h>
#import <react/renderer/core/propsConversions.h>

using namespace facebook::react;

namespace {

class ProgressProps final : public ViewProps {
 public:
  ProgressProps() = default;
  ProgressProps(const PropsParserContext &context, const ProgressProps &source, const RawProps &rawProps)
      : ViewProps(context, source, rawProps),
        value(convertRawProp(context, rawProps, "value", source.value, 0.0))
  {
  }

  // From 0 to 1.
  Float value{0.0};
};

} // namespace

extern const char TasksProgressName[] = "TasksProgress";
using ProgressNode = ConcreteViewShadowNode<TasksProgressName, ProgressProps, ViewEventEmitter>;
using ProgressDescriptor = ConcreteComponentDescriptor<ProgressNode>;

// A ring around a pie that fills clockwise from 12 o'clock, in the accent
// colour.
@interface TasksPie : NSView
@property (nonatomic) CGFloat value;
@end

@implementation TasksPie

- (instancetype)initWithFrame:(NSRect)frame
{
  if (self = [super initWithFrame:frame]) {
    [NSNotificationCenter.defaultCenter addObserver:self
                                           selector:@selector(redraw)
                                               name:NSSystemColorsDidChangeNotification
                                             object:nil];
  }
  return self;
}

- (void)dealloc
{
  [NSNotificationCenter.defaultCenter removeObserver:self];
}

- (void)redraw
{
  self.needsDisplay = YES;
}

- (void)setValue:(CGFloat)value
{
  _value = MIN(MAX(value, 0), 1);
  self.needsDisplay = YES;
  [self setAccessibilityValue:@(_value)];
}

- (BOOL)isAccessibilityElement
{
  return YES;
}

- (NSAccessibilityRole)accessibilityRole
{
  return NSAccessibilityProgressIndicatorRole;
}

- (NSNumber *)accessibilityMinValue
{
  return @0;
}

- (NSNumber *)accessibilityMaxValue
{
  return @1;
}

- (void)drawRect:(NSRect)dirtyRect
{
  CGFloat side = MIN(self.bounds.size.width, self.bounds.size.height);
  NSPoint center = NSMakePoint(NSMidX(self.bounds), NSMidY(self.bounds));
  CGFloat line = MAX(1.5, round(side * 0.09 * 2) / 2);
  [NSColor.controlAccentColor set];

  NSBezierPath *ring = [NSBezierPath bezierPath];
  [ring appendBezierPathWithArcWithCenter:center radius:(side - line) / 2 startAngle:0 endAngle:360];
  ring.lineWidth = line;
  [ring stroke];

  if (_value <= 0) return;
  CGFloat radius = side / 2 - line * 2.2;
  NSBezierPath *pie = [NSBezierPath bezierPath];
  if (_value >= 1) {
    [pie appendBezierPathWithArcWithCenter:center radius:radius startAngle:0 endAngle:360];
  } else {
    [pie moveToPoint:center];
    [pie appendBezierPathWithArcWithCenter:center
                                    radius:radius
                                startAngle:90
                                  endAngle:90 - 360 * _value
                                 clockwise:YES];
    [pie closePath];
  }
  [pie fill];
}

@end

@interface TasksProgress : RCTViewComponentView
@end

@implementation TasksProgress {
  TasksPie *_pie;
}

+ (void)load
{
  [RCTComponentViewFactory.currentComponentViewFactory registerComponentViewClass:self];
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ProgressDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = ProgressNode::defaultSharedProps();
    _pie = [[TasksPie alloc] initWithFrame:self.bounds];
    _pie.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self addSubview:_pie];
  }
  return self;
}

- (void)updateProps:(const Props::Shared &)props oldProps:(const Props::Shared &)oldProps
{
  _pie.value = static_cast<const ProgressProps &>(*props).value;
  [super updateProps:props oldProps:oldProps];
}

@end
