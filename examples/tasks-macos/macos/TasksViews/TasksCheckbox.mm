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

class CheckboxProps final : public ViewProps {
 public:
  CheckboxProps() = default;
  CheckboxProps(const PropsParserContext &context, const CheckboxProps &source, const RawProps &rawProps)
      : ViewProps(context, source, rawProps),
        checked(convertRawProp(context, rawProps, "checked", source.checked, false)),
        label(convertRawProp(context, rawProps, "label", source.label, std::string{}))
  {
  }

  bool checked{false};
  std::string label{};
};

class CheckboxEventEmitter final : public ViewEventEmitter {
 public:
  using ViewEventEmitter::ViewEventEmitter;

  void onChange(bool checked) const
  {
    dispatchEvent("change", [checked](jsi::Runtime &runtime) {
      auto payload = jsi::Object(runtime);
      payload.setProperty(runtime, "checked", checked);
      return payload;
    });
  }
};

} // namespace

extern const char TasksCheckboxName[] = "TasksCheckbox";
using CheckboxNode = ConcreteViewShadowNode<TasksCheckboxName, CheckboxProps, CheckboxEventEmitter>;
using CheckboxDescriptor = ConcreteComponentDescriptor<CheckboxNode>;

// An AppKit checkbox, centred in the view. The user's click toggles it at
// once, and `checked` then follows the app's answer.
@interface TasksCheckbox : RCTViewComponentView
@end

@implementation TasksCheckbox {
  NSButton *_button;
}

+ (void)load
{
  [RCTComponentViewFactory.currentComponentViewFactory registerComponentViewClass:self];
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<CheckboxDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    _props = CheckboxNode::defaultSharedProps();
    _button = [NSButton checkboxWithTitle:@"" target:self action:@selector(toggled:)];
    _button.controlSize = NSControlSizeLarge;
    [_button sizeToFit];
    [self addSubview:_button];
  }
  return self;
}

- (void)updateProps:(const Props::Shared &)props oldProps:(const Props::Shared &)oldProps
{
  const auto &next = static_cast<const CheckboxProps &>(*props);
  _button.state = next.checked ? NSControlStateValueOn : NSControlStateValueOff;
  _button.accessibilityLabel = RCTNSStringFromString(next.label);
  [super updateProps:props oldProps:oldProps];
}

- (void)updateLayoutMetrics:(const LayoutMetrics &)layoutMetrics
           oldLayoutMetrics:(const LayoutMetrics &)oldLayoutMetrics
{
  [super updateLayoutMetrics:layoutMetrics oldLayoutMetrics:oldLayoutMetrics];
  NSSize size = _button.frame.size;
  [_button setFrameOrigin:NSMakePoint(
                              round((self.bounds.size.width - size.width) / 2),
                              round((self.bounds.size.height - size.height) / 2))];
}

- (void)toggled:(NSButton *)sender
{
  if (_eventEmitter) {
    static_cast<const CheckboxEventEmitter &>(*_eventEmitter).onChange(sender.state == NSControlStateValueOn);
  }
}

@end
