require('./src/config/loadEnv');
const { sequelize } = require('./src/config/database');

(async () => {
  const [rates] = await sequelize.query(`
    SELECT * FROM customer_material_rates ORDER BY id LIMIT 20
  `);
  const [customers] = await sequelize.query(`
    SELECT id, company_name, cutting_rate FROM customers ORDER BY id
  `);
  console.log(JSON.stringify({ rates, customers }, null, 2));
  await sequelize.close();
})().catch(async (err) => {
  console.error(err);
  try { await sequelize.close(); } catch (_) {}
  process.exit(1);
});
