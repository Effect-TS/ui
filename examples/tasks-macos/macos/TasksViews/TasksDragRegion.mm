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
class DragRegionProps final : public ViewProps {
 public:
  DragRegionProps() = default;
  DragRegionProps(const PropsParserContext &context, const DragRegionProps &source, const RawProps &rawProps)
      : ViewProps(context, source, rawProps)
  {
  }
};

} // namespace

extern const char TasksDragRegionName[] = "TasksDragRegion";
using DragRegionNode = ConcreteViewShadowNode<TasksDragRegionName, DragRegionProps, ViewEventEmitter>;
using DragRegionDescriptor = ConcreteComponentDescriptor<DragRegionNode>;

// Moves the window when pressed where none of its children are, as a title
// bar does, and zooms it on a double click.
@interface TasksDragRegion : RCTViewComponentView
@end

@implementation TasksDragRegion

+ (void)load
{
  [RCTComponentViewFactory.currentComponentViewFactory registerComponentViewClass:self];
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<DragRegionDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = DragRegionNode::defaultSharedProps();
  }
  return self;
}

- (BOOL)mouseDownCanMoveWindow
{
  return YES;
}

- (void)mouseDown:(NSEvent *)event
{
  if (event.clickCount == 2) {
    [self.window performZoom:nil];
  } else {
    [self.window performWindowDragWithEvent:event];
  }
}

@end
