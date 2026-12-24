import type { ElementType } from 'react'
import { jsx, jsxs } from './jsx-runtime'

export { Fragment } from './jsx-runtime'
export const jsxDEV = (type: ElementType, props: Parameters<typeof jsx>[1], key: string | undefined, fixed: boolean) => (fixed ? jsxs : jsx)(type, props, key)
