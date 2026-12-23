import { Fragment } from 'react';

/** A RERA number is long: on a phone it goes on after a "/", never in the middle of a word. */
export function ReraNumber({ value }: { value: string }) {
  return value.split('/').map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? (
        <>
          /<wbr />
        </>
      ) : null}
      {part}
    </Fragment>
  ));
}
