import { forwardRef, useEffect, useImperativeHandle, useRef, type ComponentRef, type ReactNode } from 'react'
import {
  Keyboard, KeyboardAvoidingView, ScrollView, TextInput,
  type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps, type StyleProp, type ViewStyle,
} from 'react-native'

type Props = ScrollViewProps & {
  children: ReactNode
  /** Style of the outer, keyboard-avoiding view. */
  outerStyle?: StyleProp<ViewStyle>
}

type ScrollRef = ComponentRef<typeof ScrollView>

/* Room left between the field and the top of the keyboard. */
const GAP = 24

/**
 * A form that the keyboard never covers.
 *
 * On Android the app draws edge to edge (SDK 58), so the window no longer
 * shrinks when the keyboard opens and a KeyboardAvoidingView without a
 * behaviour did nothing: customers typed their password into a field hidden
 * behind the keyboard. Here the view pads itself by the keyboard's height on
 * both platforms, and once the keyboard is up, the focused field is scrolled
 * to sit just above it. Plain React Native, so it ships as an update.
 */
export const KeyboardScroll = forwardRef<ScrollRef, Props>(function KeyboardScroll (
  { children, outerStyle, onScroll, ...scroll }, ref,
) {
  const view = useRef<ScrollRef>(null)
  const offset = useRef(0)
  useImperativeHandle(ref, () => view.current as ScrollRef)

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const input = TextInput.State.currentlyFocusedInput() as unknown as
        { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null
      if (!input?.measureInWindow) return
      const keyboardTop = e.endCoordinates.screenY
      input.measureInWindow((_x, y, _w, h) => {
        const hidden = y + h + GAP - keyboardTop
        if (hidden > 0) view.current?.scrollTo({ y: offset.current + hidden, animated: true })
      })
    })
    return () => show.remove()
  }, [])

  const track = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y
    onScroll?.(e)
  }

  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, outerStyle]} behavior="padding">
      <ScrollView
        ref={view}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        scrollEventThrottle={32}
        onScroll={track}
        {...scroll}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
})
