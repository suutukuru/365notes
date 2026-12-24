/** お試し版では PDF を作らない（書体を入れていないため、ボタンも出さない） */
export const toPdf = () => Promise.reject(new Error("demo"));
