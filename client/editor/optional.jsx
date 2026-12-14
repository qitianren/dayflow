import React, { lazy, Suspense } from 'react'

// An unavailable local editor chunk must leave the surrounding note and its draft intact.
class EditorBoundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function optional(load, fallback) {
  const Component = lazy(load)
  return function OptionalEditor(props) {
    return (
      <EditorBoundary fallback={fallback(props)}>
        <Suspense fallback={<span role="status">正在加载…</span>}>
          <Component {...props} />
        </Suspense>
      </EditorBoundary>
    )
  }
}

export const Code = optional(
  () => import('./Code.jsx'),
  ({ source }) => <pre>{source}</pre>,
)
export const Formula = optional(
  () => import('./Formula.jsx'),
  ({ source }) => <code>{source}</code>,
)
export const Rich = optional(
  () => import('./Rich.jsx'),
  () => (
    <p role="alert">富文本编辑器加载失败，请切换到「编辑」继续输入。待内容保存后再重新打开工作台。</p>
  ),
)
