declare module 'opencc-js' {
  export function Converter(options: {
    from: string
    to: string
  }): (s: string) => string
}
declare module 'opencc-js/t2cn' {
  export { Converter } from 'opencc-js'
}
declare module 'opencc-js/cn2t' {
  export { Converter } from 'opencc-js'
}
