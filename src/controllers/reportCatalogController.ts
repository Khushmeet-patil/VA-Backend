import { Request, Response } from 'express';
import ReportProduct from '../models/ReportProduct';

export interface ReportCatalogModelLike {
    find: (filter: Record<string, any>) => {
        sort: (sortSpec: Record<string, 1 | -1>) => {
            lean: () => Promise<any[]>;
        };
    };
    findOne: (filter: Record<string, any>) => {
        lean: () => Promise<any | null>;
    };
}

export const createReportCatalogHandlers = (model: ReportCatalogModelLike = ReportProduct) => {
    const getReportCatalog = async (req: Request, res: Response) => {
        try {
            const filter: Record<string, any> = { isActive: true };
            const rawCategory = req.query.category;
            if (typeof rawCategory === 'string' && rawCategory.trim().length > 0) {
                filter.category = rawCategory.trim();
            }

            const reports = await model
                .find(filter)
                .sort({ sortOrder: 1, title: 1 })
                .lean();

            return res.status(200).json({
                success: true,
                count: reports.length,
                data: reports,
            });
        } catch (error: any) {
            console.error('[ReportCatalog] getReportCatalog error:', error);
            return res.status(500).json({
                success: false,
                message: 'Failed to load report catalog',
            });
        }
    };

    const getReportBySlug = async (req: Request, res: Response) => {
        try {
            const slug = typeof req.params.slug === 'string'
                ? req.params.slug.trim().toLowerCase()
                : '';

            if (!slug) {
                return res.status(400).json({
                    success: false,
                    message: 'Report slug is required',
                });
            }

            const report = await model.findOne({ slug, isActive: true }).lean();
            if (!report) {
                return res.status(404).json({
                    success: false,
                    message: 'Report not found',
                });
            }

            return res.status(200).json({
                success: true,
                data: report,
            });
        } catch (error: any) {
            console.error('[ReportCatalog] getReportBySlug error:', error);
            return res.status(500).json({
                success: false,
                message: 'Failed to load report details',
            });
        }
    };

    return { getReportCatalog, getReportBySlug };
};

export const { getReportCatalog, getReportBySlug } = createReportCatalogHandlers();
