#import <AVFoundation/AVFoundation.h>
#import <React/RCTBridgeModule.h>

/**
 * What the iPhone's sound is really set to during a voice talk (owner,
 * 2026-12-25: the other person's voice came back through the microphone).
 *
 * Apple's echo canceller runs in the call's own audio unit (LiveKit's). The
 * library's JavaScript only says whether it was asked for; whether it is on is
 * read here from the audio unit itself. Read by name, so a change inside the
 * library leaves the answer empty and breaks nothing.
 */
@interface NativeCallAudioModule : NSObject <RCTBridgeModule>
@end

@implementation NativeCallAudioModule

@synthesize moduleRegistry = _moduleRegistry;

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

- (NSObject *)callAudioDevice {
  NSObject *webrtc = (NSObject *)[self.moduleRegistry moduleForName:"WebRTCModule"];
  return [webrtc valueForKey:@"audioDeviceModule"];
}

RCT_EXPORT_METHOD(getState:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSMutableDictionary *state = [NSMutableDictionary dictionary];
  @try {
    NSObject *device = [self callAudioDevice];
    if (device != nil) {
      NSObject *processing = [device valueForKey:@"platformAudioProcessingState"];
      state[@"recording"] = [device valueForKey:@"recording"];
      state[@"requested"] = [processing valueForKey:@"voiceProcessingEnabledRequested"];
      state[@"active"] = [processing valueForKey:@"voiceProcessingEnabledActive"];
      state[@"bypassed"] = [processing valueForKey:@"voiceProcessingBypassedActive"];
    }
  } @catch (NSException *exception) {
    NSLog(@"[NativeCallAudioModule] state unavailable: %@", exception.name);
  }
  AVAudioSession *session = [AVAudioSession sharedInstance];
  state[@"category"] = session.category;
  state[@"mode"] = session.mode;
  // The kind of output only, never a device's name.
  state[@"output"] = session.currentRoute.outputs.firstObject.portType ?: @"";
  resolve(state);
}

/// Puts the session back as the call set it, after something else changed it.
RCT_EXPORT_METHOD(restoreSession:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSError *error = nil;
  AVAudioSession *session = [AVAudioSession sharedInstance];
  BOOL ok = [session setCategory:AVAudioSessionCategoryPlayAndRecord
                            mode:AVAudioSessionModeVideoChat
                         options:session.categoryOptions | AVAudioSessionCategoryOptionAllowBluetooth
                           error:&error];
  if (ok) {
    ok = [session setActive:YES error:&error];
  }
  NSLog(@"[NativeCallAudioModule] session restored ok=%d error=%@", ok, error.localizedDescription ?: @"none");
  resolve(@(ok));
}

@end
