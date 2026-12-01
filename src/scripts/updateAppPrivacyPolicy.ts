/**
 * Publishes src/policies/app-privacy-policy.html to the `app-privacy-policy` Policy record,
 * which the website shows at https://vedicastro.co.in/app-privacy-policy.
 *
 * Usage (from VA-Backend, with MONGO_URI in .env):
 *   npx ts-node src/scripts/updateAppPrivacyPolicy.ts           # preview only
 *   npx ts-node src/scripts/updateAppPrivacyPolicy.ts --apply   # write to the database
 */
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import connectDB from '../config/db';
import { Policy } from '../models/Policy';

const KEY = 'app-privacy-policy';
const TITLE = 'Privacy Policy-VedicAstro';

const run = async () => {
    const content = fs.readFileSync(path.resolve(__dirname, '../policies/app-privacy-policy.html'), 'utf8');
    await connectDB();

    const existing = await Policy.findOne({ key: KEY });
    console.log(`Current: ${existing ? `${(existing as any).content.length} chars, updated ${(existing as any).lastUpdated}` : 'none'}`);
    console.log(`New:     ${content.length} chars`);

    if (!process.argv.includes('--apply')) {
        console.log('Preview only. Re-run with --apply to publish.');
    } else {
        if (existing) {
            // Keep a copy of the old text in case it needs to be restored.
            const backup = path.resolve(__dirname, `../policies/app-privacy-policy.backup-${Date.now()}.html`);
            fs.writeFileSync(backup, (existing as any).content || '');
            console.log(`Old version saved to ${backup}`);
        }
        await Policy.findOneAndUpdate(
            { key: KEY },
            { $set: { title: TITLE, content, lastUpdated: new Date() } },
            { upsert: true }
        );
        console.log('Published.');
    }
    await mongoose.disconnect();
};

run().catch(async e => {
    console.error(e);
    await mongoose.disconnect();
    process.exit(1);
});
