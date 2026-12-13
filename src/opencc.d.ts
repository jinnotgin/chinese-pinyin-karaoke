declare module 'opencc-js' {
  export function Converter(options: {
    from: string
    to: string
  }): (s: string) => string
}
