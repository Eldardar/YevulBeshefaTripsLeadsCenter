import { InnerBanner } from "@/components/site/sections";

export default function NotFound() {
  return (
    <div id="article_detail_page">
      <InnerBanner title="העמוד לא נמצא" image="/site/images/travel-calender-bg.jpg" />
      <section className="destination-filter-sec article-detail-sec">
        <div className="container text-center">
          <h2 className="article-title">אופס, העמוד שחיפשתם לא קיים</h2>
          <p>
            <a href="/" className="btn">לדף הבית</a>
          </p>
        </div>
      </section>
    </div>
  );
}
