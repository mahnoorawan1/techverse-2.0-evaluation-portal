function StatCard({ label, value, detail, icon: Icon, accent = 'neutral' }) {
  return (
    <article className={`surface-card stat-card stat-card-${accent}`}>
      <div className="stat-card-top">
        <span className="stat-label">{label}</span>
        <span className="stat-icon"><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></span>
      </div>
      <div className="stat-value">{value}</div>
      <p className="stat-detail">{detail}</p>
    </article>
  );
}

export default StatCard;
