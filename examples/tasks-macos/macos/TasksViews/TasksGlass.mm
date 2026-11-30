#import <AppKit/AppKit.h>
#import <React/RCTComponentViewFactory.h>
#import <React/RCTViewComponentView.h>
#import <react/renderer/components/view/ConcreteViewShadowNode.h>
#import <react/renderer/components/view/ViewProps.h>
#import <react/renderer/core/ConcreteComponentDescriptor.h>

using namespace facebook::react;

namespace {

// A props type of its own: RCTViewComponentView asserts that a subclass's
// props are not plain ViewProps once they update.
class GlassProps final : public ViewProps {
 public:
  GlassProps() = default;
  GlassProps(const PropsParserContext &context, const GlassProps &source, const RawProps &rawProps)
      : ViewProps(context, source, rawProps)
  {
  }
};

} // namespace

extern const char TasksGlassName[] = "TasksGlass";
using GlassNode = ConcreteViewShadowNode<TasksGlassName, GlassProps, ViewEventEmitter>;
using GlassDescriptor = ConcreteComponentDescriptor<GlassNode>;

// The sidebar's corners, concentric with the window's.
static const CGFloat cornerRadius = 16;

// A view drawn on Liquid Glass from macOS 26, and on the sidebar material
// before it. The glass is the first subview, under the React children.
@interface TasksGlass : RCTViewComponentView
@end

@implementation TasksGlass

+ (void)load
{
  [RCTComponentViewFactory.currentComponentViewFactory registerComponentViewClass:self];
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<GlassDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = GlassNode::defaultSharedProps();
    NSView *glass;
    if (@available(macOS 26.0, *)) {
      NSGlassEffectView *view = [NSGlassEffectView new];
      view.cornerRadius = cornerRadius;
      glass = view;
    } else {
      NSVisualEffectView *view = [NSVisualEffectView new];
      view.material = NSVisualEffectMaterialSidebar;
      view.blendingMode = NSVisualEffectBlendingModeBehindWindow;
      view.state = NSVisualEffectStateFollowsWindowActiveState;
      view.wantsLayer = YES;
      view.layer.cornerRadius = cornerRadius;
      view.layer.masksToBounds = YES;
      glass = view;
    }
    glass.frame = self.bounds;
    glass.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self addSubview:glass];
  }
  return self;
}

- (void)mountChildComponentView:(RCTUIView<RCTComponentViewProtocol> *)child index:(NSInteger)index
{
  [super mountChildComponentView:child index:index + 1];
}

- (void)unmountChildComponentView:(RCTUIView<RCTComponentViewProtocol> *)child index:(NSInteger)index
{
  [super unmountChildComponentView:child index:index + 1];
}

@end
