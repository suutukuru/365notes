/**
 * 読み込み中。長くかかったら「もう一度ひらく」を出す。
 * 画面の部品（JS）が動いていないときにも効くよう、出すのは CSS、開き直すのはただのリンクで行う
 */
export function Loading() {
  return (
    <div className="loading" role="status">
      <span>ひらいています</span>
      <span className="loading__again">
        時間がかかっています
        <a href="" className="btn btn--ghost">
          もう一度ひらく
        </a>
      </span>
    </div>
  );
}
