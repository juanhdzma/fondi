export const pluralize = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`;
